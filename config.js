// From Supabase: Project Settings > API keys. The publishable key is meant to be public;
// the database rules decide who can see or change anything. Never put the secret / service_role key here.
// If these are empty the app runs as a demo with sample data.
window.TALLY_CONFIG = {
  supabaseUrl: "https://ujkdwnkjesezxybgdout.supabase.co",
  supabaseKey: "sb_publishable_G0d-4fyxYT0oOl30b7DY3Q_889-ojqM",
  pushKey: "BJwH94WPwgU_zfltnMy2uSa1Pt9MuSPIgwSBtH5XgArfyfxD9ST2yOiPLRIuBB08Z0KR055t6bxigEbQRvJLh4U"  // public half of the notification key pair: open https://<project>/functions/v1/notify to see it
};
