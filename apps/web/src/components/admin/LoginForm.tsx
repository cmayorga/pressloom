"use client";

import { useActionState } from "react";
import { signInAction, type SignInState } from "@/app/admin/actions";

export interface LoginLabels {
  email: string;
  password: string;
  submit: string;
  pending: string;
}

export function LoginForm({ labels: ui }: { labels: LoginLabels }) {
  const [state, action, pending] = useActionState<SignInState, FormData>(signInAction, {});
  return (
    <form action={action}>
      {state.error && <p className="notice error">{state.error}</p>}
      <label htmlFor="email">{ui.email}</label>
      <input id="email" name="email" type="email" autoComplete="username" required />
      <label htmlFor="password">{ui.password}</label>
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
