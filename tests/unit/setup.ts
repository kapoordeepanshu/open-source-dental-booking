Object.assign(process.env, {
  NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:1",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "test",
  SUPABASE_SECRET_KEY: "test",
  APP_URL: "https://book.clinic.example/",
  LINK_SECRET: "a-secret-used-only-in-the-unit-tests",
  CRON_SECRET: "another-test-secret",
});
