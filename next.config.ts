import type { NextConfig } from "next";


const nextConfig: NextConfig = {
    devIndicators: false,
    allowedDevOrigins: ["192.168.1.6"],
    images: {
        qualities: [90],
    },
};


export default nextConfig;