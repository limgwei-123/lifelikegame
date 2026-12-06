import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '../../api/client';
import { getAuthMethods, type AuthMethods } from '../../api/auth';
import { useSession } from '../../session/SessionProvider';

export function useAuthMethods() {
  const { api, controller, user } = useSession();
  const [methods, setMethods] = useState<AuthMethods | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const reload = useCallback(() => { setMethods(null); setError(null); setAttempt(value => value + 1); }, []);
  useEffect(() => {
    const context = controller.captureAuth(), request = new AbortController();
    if (!context) return;
    setMethods(null); setError(null);
    void getAuthMethods(api, context, request.signal).then(value => {
      if (!request.signal.aborted && controller.isCurrent(context)) setMethods(value);
    }).catch(cause => {
      if (!request.signal.aborted && controller.isCurrent(context)) setError(cause instanceof ApiError ? cause.message : '无法读取登录方式，请重试。');
    });
    return () => request.abort();
  }, [api, controller, user?.id, attempt]);
  return { methods, error, reload };
}
