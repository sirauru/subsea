import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/siteConfig";

/*
 * DOCU: Builds the sitemap.xml entries for all public pages
 * @returns {MetadataRoute.Sitemap} - List of public URLs with last modified date
 *
 */
export default function sitemap(): MetadataRoute.Sitemap {
    return [
        {
            url: `${SITE_URL}/`,
            lastModified: new Date(),
            changeFrequency: "daily",
            priority: 1,
        },
    ];
}