'use client';

import { useActionState, type CSSProperties } from 'react';
import { Button } from '@repo/ui';
import { createUser, type FormState } from './actions';

const input: CSSProperties = {
  flex: 1,
  minWidth: 0,
  padding: '8px 10px',
  border: '1px solid #d1d5db',
  borderRadius: 8,
};

export function CreateUserForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(createUser, {});

  return (
    <form action={action} style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
      <input name="name" placeholder="Name" required style={input} />
      <input name="email" type="email" placeholder="Email" required style={input} />
      <Button type="submit" disabled={pending}>
        {pending ? 'Saving…' : 'Add user'}
      </Button>
      {state.error ? (
        <p style={{ width: '100%', color: '#dc2626', margin: 0 }}>{state.error}</p>
      ) : null}
    </form>
  );
}
