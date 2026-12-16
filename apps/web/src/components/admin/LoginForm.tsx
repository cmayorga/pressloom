"use client";

import { useActionState } from "react";
import { signInAction, type SignInState } from "@/app/admin/actions";

export interface LoginLabels {
  emailLabel: string;
  passwordLabel: string;
  submit: string;
  pending: string;
}

export function LoginForm({ labels: ui }: { labels: LoginLabels }) {
  const [state, action, pending] = useActionState<SignInState, FormData>(signInAction, {});
  return (
    <form action={action}>
      {state.error && <p className="notice error">{state.error}</p>}
      <label htmlFor="email">{ui.emailLabel}</label>
      <input id="email" name="email" type="email" autoComplete="username" required />
      <label htmlFor="password">{ui.passwordLabel}</label>
      <input
        id="password"
        name="password"
        type="password"
        autoComplete="current-password"
        required
      />
      <p>
        <button className="btn-primary" type="submit" disabled={pending}>
          {pending ? ui.pending : ui.submit}
        </button>
      </p>
    </form>
  );
}
