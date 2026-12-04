import { useEffect } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { NotificationsDto, ShellSummaryDto } from '@shared/api/me';
import type { NotificationFilter } from '@shared/domain/people';
import { api, qs } from '@/lib/api';
import { joinChannel } from '@/lib/realtime';
import { useAuth } from '@/app/providers/AuthProvider';

export const notificationKeys = {
  shell: ['shell'] as const,
  list: (filter?: NotificationFilter, limit?: number) => ['notifications', filter ?? 'all', limit ?? 150] as const,
};

/**
 * Bell count and sidebar badges. Polls every 30 seconds (the PHP behaviour) and
 * refreshes at once when the user's realtime channel reports a new item.
 */
export function useShellSummary() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: notificationKeys.shell,
    queryFn: () => api.get<ShellSummaryDto>('/shell'),
    enabled: Boolean(user),
    refetchInterval: 30_000,
  });
  useEffect(() => {
    if (!user) return;
    let channel: ReturnType<typeof joinChannel> | null = null;
    try {
      channel = joinChannel(user.realtime.driver, user.realtime.userChannel, `user-${user.id}`);
      channel.on('notification:new', () => {
        void qc.invalidateQueries({ queryKey: notificationKeys.shell });
        void qc.invalidateQueries({ queryKey: ['notifications'] });
      });
    } catch {
      // Realtime not configured: the 30-second poll still keeps the bell current.
    }
    return () => channel?.close();
  }, [user, qc]);
  return query;
}

export function useNotifications(filter?: NotificationFilter, limit = 150) {
  return useQuery({
    queryKey: notificationKeys.list(filter, limit),
    queryFn: () => api.get<NotificationsDto>(`/notifications${qs({ filter, limit })}`),
  });
}

export function useMarkRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { ids?: number[]; all?: boolean }) => api.post('/notifications/read', input),
    // Optimistic update: the list and the bell change at once; the server's answer confirms it, a failure rolls it back.
    onMutate: async (input) => {
      await qc.cancelQueries({ queryKey: ['notifications'] });
      await qc.cancelQueries({ queryKey: notificationKeys.shell });
      const lists = qc.getQueriesData<NotificationsDto>({ queryKey: ['notifications'] });
      const shell = qc.getQueryData<ShellSummaryDto>(notificationKeys.shell);
      const hit = (id: number) => input.all || (input.ids?.includes(id) ?? false);
      let newlyRead = 0;
      for (const [key, data] of lists) {
        if (!data) continue;
        const items = data.items.map((n) => (!n.read && hit(n.id) ? { ...n, read: true } : n));
        const changed = data.items.filter((n) => !n.read && hit(n.id)).length;
        newlyRead = Math.max(newlyRead, changed);
        qc.setQueryData<NotificationsDto>(key, { ...data, items, unread: input.all ? 0 : Math.max(0, data.unread - changed) });
      }
      if (shell) qc.setQueryData<ShellSummaryDto>(notificationKeys.shell, { ...shell, unread: input.all ? 0 : Math.max(0, shell.unread - (newlyRead || input.ids?.length || 0)) });
      return { lists, shell };
    },
    onError: (_e, _input, ctx) => {
      ctx?.lists.forEach(([key, data]) => qc.setQueryData<NotificationsDto | undefined>(key, data));
      if (ctx?.shell) qc.setQueryData(notificationKeys.shell, ctx.shell);
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ['notifications'] });
      void qc.invalidateQueries({ queryKey: notificationKeys.shell });
    },
  });
}

export function useClearRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.delete('/notifications/read'),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['notifications'] }),
  });
}
