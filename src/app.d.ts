// See https://svelte.dev/docs/kit/types#app.d.ts
import type { User } from '#lib/server/repo/users.ts';

declare global {
	namespace App {
		interface Locals {
			theme: 'dark' | 'light';
			user: User | null;
		}
	}
}

export {};
