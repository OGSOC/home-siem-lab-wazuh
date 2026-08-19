function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

async function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return null;
  return navigator.serviceWorker.register('/sw.js');
}

async function enablePushNotifications() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
    alert('Push notifications are not supported in this browser. On iOS, add this app to your Home Screen first (Share > Add to Home Screen), then open it from there.');
    return false;
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    alert('Notifications were not enabled. You can turn them on later from your browser/app settings.');
    return false;
  }

  const reg = await navigator.serviceWorker.ready;
  const { publicKey } = await fetch('/api/push/public-key').then((r) => r.json());

  if (!publicKey) {
    alert('The server has not been configured with VAPID push keys yet (see README). Notifications will not work until that is set up.');
    return false;
  }

  let subscription = await reg.pushManager.getSubscription();
  if (!subscription) {
    subscription = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey),
    });
  }

  await fetch('/api/push/subscribe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(subscription),
  });

  return true;
}

window.PushClient = { registerServiceWorker, enablePushNotifications };
