import { render } from 'preact';
import { registerSW } from 'virtual:pwa-register';
import { App } from './app';
import './styles.css';
import './orokin.css';
import './layout.css';
import './news.css';
import './codex.css';
import './calculator.css';
import './activities.css';
import './changes.css';

const root = document.getElementById('app');
if (root) render(<App />, root);

// При обновлении service worker перезагружаем страницу один раз, чтобы
// пользователь сразу получил новую тему и данные, а не старый кеш.
if ('serviceWorker' in navigator) {
  let hadController = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController) {
      hadController = true;
      return;
    }
    window.location.reload();
  });
}

// autoUpdate: новый Service Worker сам активируется при следующем заходе.
registerSW({ immediate: true });
