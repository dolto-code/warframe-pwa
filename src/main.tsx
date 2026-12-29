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
import './bestiary.css';

const root = document.getElementById('app');
if (root) render(<App />, root);

const UPDATE_POLL_MS = 15 * 60 * 1000;
// Сколько ждём штатного обновления через новый SW, прежде чем сбросить кэш вручную.
const FORCE_UPDATE_DELAY_MS = 12_000;

let forcingUpdate = false;

async function resetCachesAndReload(registration: ServiceWorkerRegistration | null) {
  if (forcingUpdate) return;
  forcingUpdate = true;
  try {
    await registration?.unregister();
  } catch {
    // игнорируем: всё равно перезагружаемся
  }
  try {
    const keys = await caches.keys();
    await Promise.all(keys.map((key) => caches.delete(key)));
  } catch {
    // Cache API может быть недоступен — перезагрузка всё равно поможет
  }
  window.location.reload();
}

// Сверяем сборку открытой страницы с version.json на сервере. Если на сайте уже
// новая версия, а SW её не подхватил, снимаем SW и чистим кэш — это лечит
// «застрявшую» старую сборку, из-за которой ссылки открывали прошлый релиз.
async function checkServerVersion(registration?: ServiceWorkerRegistration | null) {
  if (forcingUpdate) return;
  try {
    const response = await fetch(`./version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!response.ok) return;
    const data = (await response.json()) as { build?: string };
    if (!data.build || data.build === __BUILD_ID__) return;
    const target = data.build;
    // Одна попытка на целевую сборку: при рассогласованных файлах на сервере не зацикливаемся.
    if (sessionStorage.getItem('wf:update-target') === target) return;
    sessionStorage.setItem('wf:update-target', target);
    const reg = registration ?? (await navigator.serviceWorker.getRegistration());
    await reg?.update().catch(() => {});
    // Обычно новый SW (skipWaiting + clientsClaim) сам активируется и перезагружает
    // страницу через controllerchange. Если этого не случилось — таймаут-страховка.
    window.setTimeout(() => {
      void resetCachesAndReload(reg ?? null);
    }, FORCE_UPDATE_DELAY_MS);
  } catch {
    // офлайн или version.json ещё не задеплоен — не мешаем работе приложения
  }
}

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
registerSW({
  immediate: true,
  onRegisteredSW(_swUrl, registration) {
    if (!registration) return;
    const check = () => {
      void registration.update().catch(() => {});
      void checkServerVersion(registration);
    };
    // Возврат на вкладку, фокус и появление сети — самые частые моменты после деплоя.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') check();
    });
    window.addEventListener('focus', check);
    window.addEventListener('online', check);
    window.addEventListener('pageshow', check);
    window.setInterval(check, UPDATE_POLL_MS);
    void checkServerVersion(registration);
  },
});
