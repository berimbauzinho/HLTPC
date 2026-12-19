import { provider, supabaseRequest } from "./storage.js";

// Executa a cada 3 dias (12:00 UTC) para evitar pausa automática por inatividade no plano gratuito do Supabase.
export const config = {
  schedule: "0 12 */3 * *"
};

export default async () => {
  if (provider() !== "supabase") {
    return new Response("skipped", { status: 200 });
  }

  await supabaseRequest("/rest/v1/hltpc_objects?select=key&limit=1");
  return new Response("ok", { status: 200 });
};
