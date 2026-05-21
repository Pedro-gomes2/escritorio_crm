import { supabase } from './supabase-config.js';

export async function signIn(email, senha) {
  const { data, error } = await supabase.auth.signInWithPassword({ email, password: senha });
  return { data, error };
}

export async function signOut() {
  await supabase.auth.signOut();
  window.location.href = 'login.html';
}

export async function getSession() {
  const { data: { session } } = await supabase.auth.getSession();
  return session;
}

export async function requireAuth() {
  const session = await getSession();
  if (!session) {
    window.location.href = 'login.html';
    return null;
  }
  return session;
}

supabase.auth.onAuthStateChange((event) => {
  if (event === 'SIGNED_OUT' && !location.pathname.endsWith('login.html') && !location.pathname.endsWith('cliente.html')) {
    window.location.href = 'login.html';
  }
});
