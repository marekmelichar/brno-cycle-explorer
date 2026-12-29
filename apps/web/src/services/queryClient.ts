import { QueryClient } from '@tanstack/react-query';

export const queryClient = new QueryClient({ defaultOptions: {
  // 'always': without a signal the stored data must be asked for, and the rest must fail aloud instead of waiting
  queries: { refetchOnWindowFocus: false, networkMode: 'always' },
  mutations: { networkMode: 'always' },
} });
