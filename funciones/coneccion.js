// Supabase connection configuration
const SUPABASE_URL = 'https://ivadayqdruaitkniurbs.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_S1beS1AK23kwjWG-CCN2Xg_c82EU7Qv';

// Initialize Supabase client
const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);

// Export for use in other modules
window.supabaseClient = supabaseClient;