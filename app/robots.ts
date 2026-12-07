import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/siteConfig";

/*
 * DOCU: Builds robots.txt rules
 * @returns {MetadataRoute.Robots} - Crawler rules and sitemap location
 *
 */
export default function robots(): MetadataRoute.Robots {
    return {
        rules: [
            {
                userAgent: "*",
                allow: "/",
                disallow: "/api/",
            },
        ],
        sitemap: `${SITE_URL}/sitemap.xml`,
    };
}