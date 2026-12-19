import React, { useState } from 'react';
import { logout } from '../navigation/navigationRef';
import { Button, IconButton, Sheet } from './ui';

export default function LogoutButton({ text }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <IconButton icon="log-out-outline" label="Log out" onPress={() => setOpen(true)} />
      <Sheet open={open} title="Log out?" text={text} onClose={() => setOpen(false)}>
        <Button title="Log out" kind="danger" onPress={logout} />
        <Button title="Stay" kind="plain" onPress={() => setOpen(false)} />
      </Sheet>
    </>
  );
}
