import withPWA from "next-pwa";

const isProductionBuild = process.env.NODE_ENV === "production";

const nextConfig = {
  turbopack: {}
};

export default withPWA({
  dest: "public",
  disable: !isProductionBuild,
  register: true,
  skipWaiting: true
})(nextConfig);
