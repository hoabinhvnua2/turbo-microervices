'use server';

import { revalidatePath } from 'next/cache';
import { ApiError, api } from '@/lib/api';

export interface FormState {
  error?: string;
  ok?: boolean;
}

export async function createUser(_prev: FormState, formData: FormData): Promise<FormState> {
  try {
    await api.createUser({
      email: String(formData.get('email') ?? ''),
      name: String(formData.get('name') ?? ''),
    });
    revalidatePath('/');
    return { ok: true };
  } catch (e) {
    return { error: e instanceof ApiError ? e.message : 'Unexpected error' };
  }
}

export async function deleteUser(id: string) {
  await api.deleteUser(id);
  revalidatePath('/');
}
