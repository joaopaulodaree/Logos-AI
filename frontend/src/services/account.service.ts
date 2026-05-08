import { apiFetch } from './api';

export async function changePassword(input: {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}) {
  return apiFetch<{ success: boolean }>('/account/password', {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

export async function deleteAccount(input: { password: string; confirmation: 'DELETE' }) {
  return apiFetch<{ success: boolean }>('/account', {
    method: 'DELETE',
    body: JSON.stringify(input),
  });
}
