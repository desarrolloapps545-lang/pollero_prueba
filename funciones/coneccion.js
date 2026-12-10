// Supabase connection configuration
const SUPABASE_URL = 'https://ivadayqdruaitkniurbs.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_S1beS1AK23kwjWG-CCN2Xg_c82EU7Qv';
const SUPABASE_SERVICE_KEY = 'sb_secret_SnHZTsNgUv-YW3aXiV7U9g_ngRDMJM2';

// Export globally for Edge Function calls
window.SUPABASE_URL = SUPABASE_URL;

// Initialize Supabase client (public, for regular operations)
const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);

// Admin client (service role) for user management
const supabaseAdmin = window.supabase.createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);

// Export for use in other modules
window.supabaseClient = supabaseClient;
window.supabaseAdmin = supabaseAdmin;