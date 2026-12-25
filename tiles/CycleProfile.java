import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.onthegomap.planetiler.FeatureCollector;
import com.onthegomap.planetiler.FeatureMerge;
import com.onthegomap.planetiler.Planetiler;
import com.onthegomap.planetiler.Profile;
import com.onthegomap.planetiler.VectorTile;
import com.onthegomap.planetiler.config.Arguments;
import com.onthegomap.planetiler.reader.SourceFeature;
import com.onthegomap.planetiler.reader.WithTags;
import com.onthegomap.planetiler.reader.osm.OsmElement;
import com.onthegomap.planetiler.reader.osm.OsmRelationInfo;
import com.onthegomap.planetiler.reader.osm.OsmSourceFeature;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * Cycling overlay tiles from OpenStreetMap: layers cycle_routes, cycle_ways and cycle_poi.
 * One source file, run directly against the Planetiler jar (see build.sh); no Maven project.
 *
 * Every tile carries the complete tags at every zoom, because the web app reads the details of a
 * clicked feature from the tile: a tag left out would be shown as "not in OSM".
 */
public class CycleProfile implements Profile {

  static final int MAX_ZOOM = 14;
  static final Set<String> BICYCLE_OK = Set.of("yes", "designated", "permissive", "official");
  static final Set<String> BICYCLE_BANNED = Set.of("no", "private", "use_sidepath");
  static final Set<String> ACCESS_BANNED = Set.of("no", "private");
  static final Set<String> MAIN_ROADS = Set.of("trunk", "trunk_link", "primary", "primary_link", "secondary", "secondary_link",
    "tertiary", "tertiary_link", "cycleway");
  static final Set<String> MINOR_WAYS = Set.of("unclassified", "residential", "living_street", "service", "track", "path", "road", "busway");
  /** Open to bicycles only when a tag says so. */
  static final Set<String> FOOT_WAYS = Set.of("footway", "pedestrian", "bridleway");

  private final SurfaceRules surface;

  CycleProfile(SurfaceRules surface) {
    this.surface = surface;
  }

  // ---------- surface (same rules as packages/geo/src/surface.ts) ----------

  static class SurfaceRules {
    static final List<String> ORDER = List.of("paved", "gravel", "rough");
    private final JsonNode json;

    SurfaceRules(Path file) throws Exception {
      json = new ObjectMapper().readTree(Files.readAllBytes(file));
    }

    private static boolean has(JsonNode list, String value) {
      for (JsonNode n : list) if (n.asText().equals(value)) return true;
      return false;
    }

    String classify(String surface, String smoothness, String tracktype) {
      int worst = -1;
      for (String part : (surface == null ? "" : surface).split(";")) {
        String v = part.trim();
        if (v.isEmpty()) continue;
        String cls = has(json.at("/gravelWhenFirm/surface"), v) && has(json.at("/gravelWhenFirm/tracktype"), tracktype) ? "gravel" :
          ORDER.stream().filter(c -> has(json.get("surface").get(c), v)).findFirst().orElse(null);
        if (cls == null) return "unknown";
        worst = Math.max(worst, ORDER.indexOf(cls));
      }
      if (worst < 0) return "unknown";
      if (has(json.get("roughSmoothness"), smoothness)) return "rough";
      if (worst == 1 && has(json.get("roughTracktype"), tracktype)) return "rough";
      return ORDER.get(worst);
    }
  }

  // ---------- routes: relation tags copied to the member ways ----------

  record Route(@Override long id, String type, String ref, String name, String network) implements OsmRelationInfo {}

  static final List<String> NETWORKS = List.of("icn", "ncn", "rcn", "lcn");

  @Override
  public List<OsmRelationInfo> preprocessOsmRelation(OsmElement.Relation r) {
    if (r.hasTag("type", "route") && r.hasTag("route", "bicycle", "mtb") && !r.hasTag("state", "proposed")) {
      return List.of(new Route(r.id(), r.getString("route"), r.getString("ref"), r.getString("name"), r.getString("network")));
    }
    return null;
  }

  /** Attributes of a way that belongs to these routes: every number is kept, the most important network first. */
  static Map<String, String> routeAttrs(List<Route> routes) throws Exception {
    List<Route> sorted = routes.stream().distinct().sorted(Comparator
      .comparingInt((Route r) -> r.network != null && NETWORKS.contains(r.network) ? NETWORKS.indexOf(r.network) : NETWORKS.size())
      .thenComparing(r -> r.ref == null ? "~" : r.ref)
      .thenComparingLong(Route::id)).toList();
    Map<String, String> out = new java.util.HashMap<>();
    out.put("ref", join(sorted.stream().map(Route::ref).toList()));
    out.put("name", join(sorted.stream().map(Route::name).toList()));
    out.put("network", join(sorted.stream().map(Route::network).toList()));
    // the joined lists skip missing values, so the detail panel needs the pairs as well
    List<Map<String, String>> pairs = new ArrayList<>();
    for (Route r : sorted) {
      Map<String, String> p = new java.util.LinkedHashMap<>();
      if (r.ref != null) p.put("ref", r.ref);
      if (r.name != null) p.put("name", r.name);
      if (r.network != null) p.put("network", r.network);
      p.put("route", r.type);
      if (!pairs.contains(p)) pairs.add(p);
    }
    out.put("routes", new ObjectMapper().writeValueAsString(pairs));
    return out;
  }

  private static String join(List<String> values) {
    String s = values.stream().filter(Objects::nonNull).distinct().collect(Collectors.joining(";"));
    return s.isEmpty() ? null : s;
  }

  // ---------- ways ----------

  /** Minimum zoom of a way that can be cycled, or -1 when it is not for bicycles. */
  static int wayMinZoom(WithTags t) {
    String highway = t.getString("highway", "");
    String bicycle = t.getString("bicycle", "");
    if (BICYCLE_BANNED.contains(bicycle) || t.hasTag("motorroad", "yes") || t.hasTag("area", "yes")) return -1;
    if (!BICYCLE_OK.contains(bicycle) && (ACCESS_BANNED.contains(t.getString("access", "")) || ACCESS_BANNED.contains(t.getString("vehicle", "")))) return -1;
    if (MAIN_ROADS.contains(highway)) return 11;
    if (highway.equals("service") && t.hasTag("service", "driveway", "parking_aisle", "drive-through")) return -1;
    if (MINOR_WAYS.contains(highway)) return 12;
    if (FOOT_WAYS.contains(highway)) return BICYCLE_OK.contains(bicycle) ? 12 : -1;
    return -1;
  }

  // ---------- stops ----------

  static String poiType(WithTags t) {
    if (ACCESS_BANNED.contains(t.getString("access", ""))) return null;
    if (t.hasTag("amenity", "drinking_water") && !t.hasTag("drinking_water", "no")) return "water";
    if (t.hasTag("drinking_water", "yes") &&
      (t.hasTag("amenity", "fountain", "water_point", "watering_place") || t.hasTag("man_made", "water_tap", "water_well") || t.hasTag("natural", "spring"))) return "water";
    if (t.hasTag("amenity", "restaurant")) return "restaurant";
    if (t.hasTag("amenity", "cafe")) return "cafe";
    if (t.hasTag("amenity", "pub", "biergarten")) return "pub";
    if (t.hasTag("shop", "bicycle")) return "bike_shop";
    if (t.hasTag("amenity", "bicycle_repair_station")) return "repair";
    if (t.hasTag("amenity", "bicycle_parking")) return "parking";
    if (t.hasTag("railway", "station", "halt") && !t.hasTag("station", "subway", "light_rail", "funicular", "miniature", "monorail") &&
      !t.hasTag("usage", "tourism")) return "station";
    return null;
  }

  static String osmId(SourceFeature f) {
    OsmElement e = f instanceof OsmSourceFeature<?> o ? (OsmElement) o.originalElement() : null;
    String kind = e instanceof OsmElement.Node ? "node" : e instanceof OsmElement.Way ? "way" : e instanceof OsmElement.Relation ? "relation" : null;
    return kind == null ? null : kind + "/" + e.id();
  }

  @Override
  public void processFeature(SourceFeature f, FeatureCollector out) {
    if (f.canBeLine()) {
      List<Route> routes = f.relationInfo(Route.class, true).stream().map(m -> m.relation()).toList();
      if (!routes.isEmpty()) {
        var line = out.line("cycle_routes").setZoomRange(7, MAX_ZOOM).setMinPixelSize(0);
        try {
          routeAttrs(routes).forEach(line::setAttr);
        } catch (Exception e) {
          throw new IllegalStateException(e);
        }
      }
      int minZoom = wayMinZoom(f);
      if (minZoom >= 0) {
        out.line("cycle_ways").setZoomRange(minZoom, MAX_ZOOM).setMinPixelSize(0)
          .setAttr("highway", f.getString("highway"))
          .setAttr("surface", f.getString("surface"))
          .setAttr("smoothness", f.getString("smoothness"))
          .setAttr("tracktype", f.getString("tracktype"))
          .setAttr("bicycle", f.getString("bicycle"))
          .setAttr("class", surface.classify(f.getString("surface"), f.getString("smoothness"), f.getString("tracktype")));
      }
    }
    String type = f.isPoint() || f.canBePolygon() ? poiType(f) : null;
    if (type != null) {
      (f.isPoint() ? out.point("cycle_poi") : out.pointOnSurface("cycle_poi"))
        .setZoomRange(type.equals("station") ? 11 : type.equals("parking") ? 14 : 13, MAX_ZOOM)
        .setBufferPixels(16)
        .setAttr("type", type)
        .setAttr("name", f.getString("name"))
        .setAttr("opening_hours", f.getString("opening_hours"))
        .setAttr("repair", type.equals("bike_shop") ? f.getString("service:bicycle:repair") : null)
        .setAttr("osm", osmId(f));
    }
  }

  @Override
  public List<VectorTile.Feature> postProcessLayerFeatures(String layer, int zoom, List<VectorTile.Feature> items) {
    if (layer.equals("cycle_poi")) return items;
    return FeatureMerge.mergeLineStrings(items, zoom == MAX_ZOOM ? 0 : 0.5, zoom == MAX_ZOOM ? 0.0625 : 0.2, 4);
  }

  @Override
  public String name() {
    return "Cycling overlay";
  }

  @Override
  public String attribution() {
    return "<a href=\"https://www.openstreetmap.org/copyright\" target=\"_blank\">&copy; OpenStreetMap contributors</a>";
  }

  @Override
  public boolean isOverlay() {
    return true;
  }

  // ---------- self-test: runs before every build ----------

  static void check(String what, Object expected, Object actual) {
    if (!Objects.equals(expected, actual)) throw new AssertionError(what + ": expected " + expected + ", got " + actual);
  }

  static void selfTest(SurfaceRules rules, Path cases) throws Exception {
    int n = 0;
    for (JsonNode c : new ObjectMapper().readTree(Files.readAllBytes(cases))) {
      JsonNode t = c.get("tags");
      check(c.get("why").asText(), c.get("class").asText(),
        rules.classify(t.path("surface").asText(null), t.path("smoothness").asText(null), t.path("tracktype").asText(null)));
      n++;
    }
    Map<String, String> a = routeAttrs(List.of(new Route(3, "mtb", "5005", null, "lcn"), new Route(1, "bicycle", "5", "Brno – Wien", "ncn"),
      new Route(2, "bicycle", null, "Bez čísla", null), new Route(4, "bicycle", "EV4", "Brno – Wien", "icn")));
    check("all route numbers", "EV4;5;5005", a.get("ref"));
    check("names once", "Brno – Wien;Bez čísla", a.get("name"));
    check("networks", "icn;ncn;lcn", a.get("network"));
    check("route pairs", 4, new ObjectMapper().readTree(a.get("routes")).size());
    check("footway", -1, wayMinZoom(WithTags.from(Map.of("highway", "footway"))));
    check("footway for bikes", 12, wayMinZoom(WithTags.from(Map.of("highway", "footway", "bicycle", "yes"))));
    check("motorway", -1, wayMinZoom(WithTags.from(Map.of("highway", "motorway"))));
    check("private road", -1, wayMinZoom(WithTags.from(Map.of("highway", "service", "access", "private"))));
    check("private road open to bikes", 12, wayMinZoom(WithTags.from(Map.of("highway", "service", "access", "private", "bicycle", "yes"))));
    check("fountain", null, poiType(WithTags.from(Map.of("amenity", "fountain"))));
    check("drinking fountain", "water", poiType(WithTags.from(Map.of("amenity", "fountain", "drinking_water", "yes"))));
    check("halt", "station", poiType(WithTags.from(Map.of("railway", "halt"))));
    check("metro", null, poiType(WithTags.from(Map.of("railway", "station", "station", "subway"))));
    System.out.println("Self-test OK (" + n + " surface cases)");
  }

  public static void main(String[] argv) throws Exception {
    Arguments args = Arguments.fromArgsOrConfigFile(argv);
    SurfaceRules rules = new SurfaceRules(Path.of("packages/geo/src/surface-rules.json"));
    selfTest(rules, Path.of("packages/geo/test/surface-cases.json"));
    if (args.getBoolean("test_only", "only run the self-test", false)) return;
    Planetiler.create(args)
      .setProfile(new CycleProfile(rules))
      .addOsmSource("osm", Path.of("tiles/build/extract.osm.pbf"))
      .overwriteOutput(Path.of("tiles/build/cycle.pmtiles"))
      .run();
  }
}
