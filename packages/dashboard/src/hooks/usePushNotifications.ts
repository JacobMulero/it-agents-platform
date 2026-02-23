import { useCallback, useEffect, useState } from 'react';
import { useApiClient } from './useApiClient.js';

function urlBase64ToUint8Array(base64String: string) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function usePushNotifications() {
  const api = useApiClient();
  const [supported, setSupported] = useState(false);
  const [permission, setPermission] = useState<NotificationPermission>('default');
  const [subscribed, setSubscribed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const isSupported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
    setSupported(isSupported);
    if ('Notification' in window) {
      setPermission(Notification.permission);
    }

    if (!isSupported) return;

    navigator.serviceWorker.ready
      .then((registration) => registration.pushManager.getSubscription())
      .then((subscription) => setSubscribed(Boolean(subscription)))
      .catch(() => setSubscribed(false));
  }, []);

  const subscribe = useCallback(async () => {
    setError(null);
    if (!supported) return;
    const result = await Notification.requestPermission();
    setPermission(result);
    if (result !== 'granted') {
      setError('Permiso de notificaciones denegado');
      return;
    }

    setLoading(true);
    try {
      const keyRes = await api.get<{ data: { publicKey: string } }>('/notifications/push/public-key');
      const publicKey = keyRes.data.publicKey;
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      });

      await api.post('/users/me/push-subscriptions', subscription.toJSON());
      setSubscribed(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo activar push');
    } finally {
      setLoading(false);
    }
  }, [api, supported]);

  const unsubscribe = useCallback(async () => {
    setError(null);
    setLoading(true);
    try {
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();
      if (subscription) {
        const endpoint = subscription.endpoint;
        await subscription.unsubscribe();
        await api.del(`/users/me/push-subscriptions?endpoint=${encodeURIComponent(endpoint)}`);
      }
      setSubscribed(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo desactivar push');
    } finally {
      setLoading(false);
    }
  }, [api]);

  return {
    supported,
    permission,
    subscribed,
    loading,
    error,
    subscribe,
    unsubscribe,
  };
}
