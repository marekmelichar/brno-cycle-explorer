import { registerRootComponent } from 'expo';
import './src/recorder'; // the task has to be known even when the system starts the app without its screen
import App from './src/App';

registerRootComponent(App);
