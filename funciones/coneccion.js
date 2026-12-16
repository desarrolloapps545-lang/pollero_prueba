// Supabase connection configuration
const SUPABASE_URL = 'https://ivadayqdruaitkniurbs.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Iml2YWRheXFkcnVhaXRrbml1cmJzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY0OTQxMTcsImV4cCI6MjExMjA3MDExN30.J2NvN3qs8kdF4lEGN1OMxo6M8ANviWsFgqgU9uw-21I';

// Export globally for Edge Function calls
window.SUPABASE_URL = SUPABASE_URL;

// Initialize Supabase client (public, for regular operations)
const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);

// Export for use in other modules
window.supabaseClient = supabaseClient;