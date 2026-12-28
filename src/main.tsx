import { render } from 'preact';
import { registerSW } from 'virtual:pwa-register';
import { App } from './app';
import './styles.css';
import './orokin.css';

const root = document.getElementById('app');
if (root) render(<App />, root);

// autoUpdate: новый Service Worker сам активируется при следующем заходе.
registerSW({ immediate: true });
