import { json } from '../../_lib.js';

// Retired collective controls. Personal credentials are managed in Settings.
const retired = () => json({ error: 'Manage your own AI keys in Settings.' }, 410, { 'cache-control': 'no-store' });
export const onRequestGet = retired;
export const onRequestPost = retired;
export const onRequestDelete = retired;
