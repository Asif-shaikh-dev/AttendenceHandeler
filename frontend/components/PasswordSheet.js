import React, { useState } from 'react';
import { Button, Field, Sheet } from './ui';

// Gives someone a new password. `onSave` resolves to true when it worked.
export default function PasswordSheet({ person, saving, onSave, onClose }) {
  const [password, setPassword] = useState('');
  const close = () => {
    setPassword('');
    onClose();
  };
  const submit = async () => {
    if (await onSave(password)) close();
  };
  return (
    <Sheet open={Boolean(person)} title="New password" text={person ? `For ${person.name}. Their old password stops working.` : ''} onClose={close}>
      <Field label="New password (at least 8 characters)" password value={password} onChangeText={setPassword} autoCapitalize="none" autoComplete="new-password" />
      <Button title="Save password" onPress={submit} loading={saving} disabled={password.length < 8} />
      <Button title="Cancel" kind="plain" onPress={close} />
    </Sheet>
  );
}
