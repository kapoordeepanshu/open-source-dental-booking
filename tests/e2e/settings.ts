const baseUrl = process.env.E2E_BASE_URL ?? "http://localhost:3500";

export const settings = {
  baseUrl,
  supabaseUrl: process.env.E2E_SUPABASE_URL ?? "http://127.0.0.1:3501",
  secretKey: process.env.E2E_SUPABASE_SECRET_KEY ?? "sb_secret_local_demo",
  resendUrl: "http://127.0.0.1:3510",
  webhookSecret: "whsec_dGVzdC1zZWNyZXQtdGVzdC1zZWNyZXQ=",
};

export const people = {
  admin: { email: "e2e-admin@clinic.example", password: "e2e-admin-password" },
  staff: { email: "e2e-staff@clinic.example", password: "e2e-staff-password" },
  stranger: { email: "e2e-stranger@clinic.example", password: "e2e-stranger-password" },
};

export const ids = {
  checkup: "10000000-0000-4000-8000-000000000001",
  polish: "10000000-0000-4000-8000-000000000002",
  filling: "10000000-0000-4000-8000-000000000003",
  rootCanal: "10000000-0000-4000-8000-000000000005",
  wisdom: "10000000-0000-4000-8000-000000000006",
  amara: "20000000-0000-4000-8000-000000000001",
  tomasz: "20000000-0000-4000-8000-000000000002",
  priya: "20000000-0000-4000-8000-000000000003",
};
