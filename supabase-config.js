// supabase-config.js
// PREENCHA com os valores do seu projeto em Supabase Dashboard → Settings → API.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const SUPABASE_URL = 'https://gfaspbpuezdehibollrn.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImdmYXNwYnB1ZXpkZWhpYm9sbHJuIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzkzNzgzMTIsImV4cCI6MjA5NDk1NDMxMn0.WZcWBnAW_xH4I2mOvL1f7t2EdUriZaso75nmjvARoWw';

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
  },
});
