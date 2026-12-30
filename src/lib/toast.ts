import React from 'react';
import { emitToast } from '@/lib/notificationsEngine';

const dispatchWhisper = (
  title: string,
  message: string,
  type: 'success' | 'error' | 'warning' | 'system' | 'info' = 'system',
  data?: any
) => {
  emitToast({
    title,
    message: String(message),
    type,
    link: data?.link,
    duration: data?.duration,
    force: Boolean(data?.force),
  });
};

export const toast = Object.assign(
  (message: string | React.ReactNode, data?: any) => {
    dispatchWhisper('Notification', String(message), 'system', data);
  },
  {
    success: (message: string | React.ReactNode, data?: any) => {
      dispatchWhisper('Success', String(message), 'success', data);
    },
    error: (message: string | React.ReactNode, data?: any) => {
      dispatchWhisper('Error', String(message), 'error', data);
    },
    info: (message: string | React.ReactNode, data?: any) => {
      dispatchWhisper('Info', String(message), 'info', data);
    },
    warning: (message: string | React.ReactNode, data?: any) => {
      dispatchWhisper('Warning', String(message), 'warning', data);
    },
    loading: (message: string | React.ReactNode, data?: any) => {
      dispatchWhisper('Loading', String(message), 'system', data);
      return 'loading-toast-id';
    },
    dismiss: (_id?: string) => {
      dispatchWhisper('Done', 'Action completed', 'system');
    },
    promise: (
      promise: Promise<any>,
      data: {
        loading: string;
        success: string | ((data: any) => string);
        error: string | ((error: any) => string);
      }
    ) => {
      dispatchWhisper('Processing', data.loading, 'system');
      promise
        .then((res) => {
          const successMsg =
            typeof data.success === 'function' ? data.success(res) : data.success;
          dispatchWhisper('Success', successMsg, 'success');
        })
        .catch((err) => {
          const errorMsg = typeof data.error === 'function' ? data.error(err) : data.error;
          dispatchWhisper('Error', errorMsg, 'error');
        });
      return promise;
    },
  }
);
