import { Component, Suspense, lazy, type ComponentType, type ReactNode } from 'react';
import { Typography } from '@mui/material';
import { useI18n } from '../i18n';

/** A component of a file that is downloaded only when it is needed. */
export const later = <K extends string, P>(load: () => Promise<Record<K, ComponentType<P>>>, name: K) => lazy(async () => ({ default: (await load())[name] }));

function Failed() {
  const { t } = useI18n();
  return <Typography color="text.secondary" role="alert" sx={{ p: 2 }}>{t('app.partFailed')}</Typography>;
}

/** Around a `later` component: a file that cannot be downloaded must not take the whole app down. */
export class Later extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError = () => ({ failed: true });
  render() {
    return this.state.failed ? <Failed /> : <Suspense fallback={null}>{this.props.children}</Suspense>;
  }
}
