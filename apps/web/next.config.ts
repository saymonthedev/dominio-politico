import type { NextConfig } from "next";

const config: NextConfig = {
  transpilePackages: ["@dp/engine", "@dp/data"],
  // cada publicação com identidade própria: a aba aberta sabe quando ficou desatualizada
  deploymentId: process.env.VERCEL_DEPLOYMENT_ID,
  // identidade da publicação: na Vercel, a dela; no servidor próprio, o commit (APP_BUILD, posto pelo deploy)
  env: { NEXT_PUBLIC_BUILD: process.env.VERCEL_DEPLOYMENT_ID ?? process.env.APP_BUILD ?? process.env.VERCEL_GIT_COMMIT_SHA ?? "dev" },
  experimental: {
    // fotos das sugestões (até 3, já reduzidas na tela); a Vercel aceita até 4,5 MB por requisição
    serverActions: { bodySizeLimit: "4mb" },
  },
  // endereços que abrem o mesmo site levam ao domínio oficial (um só endereço para o Google),
  // direto na borda da Vercel, sem rodar função nenhuma
  async redirects() {
    return [
      {
        source: "/:path*",
        has: [{ type: "host", value: "dominio-politico.vercel.app" }],
        destination: "https://dominio-politico.com.br/:path*",
        permanent: true,
      },
      // endereços antigos da tela de pagamento (o apoio por Pix e a assinatura)
      { source: "/apoie", destination: "/comprar", permanent: true },
      { source: "/assinar", destination: "/comprar", permanent: false },
    ];
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
      { source: "/jogo/(.*)", headers: [{ key: "X-Robots-Tag", value: "noindex" }] },
    ];
  },
};

export default config;
