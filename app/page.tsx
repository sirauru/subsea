import { Dashboard } from "@/components/Dashboard";
import { JsonLd } from "@/components/JsonLd";
import { OG_IMAGE, SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@/lib/siteConfig";

const STRUCTURED_DATA = {
    "@context": "https://schema.org",
    "@graph": [
        {
            "@type": "WebSite",
            "@id": `${SITE_URL}/#website`,
            url: `${SITE_URL}/`,
            name: SITE_NAME,
            description: SITE_DESCRIPTION,
            inLanguage: "en",
        },
        {
            "@type": "WebApplication",
            "@id": `${SITE_URL}/#app`,
            url: `${SITE_URL}/`,
            name: SITE_NAME,
            description: SITE_DESCRIPTION,
            applicationCategory: "DeveloperApplication",
            operatingSystem: "Any",
            browserRequirements: "Requires JavaScript",
            image: `${SITE_URL}${OG_IMAGE.url}`,
            isPartOf: { "@id": `${SITE_URL}/#website` },
            offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
            author: {
                "@type": "Person",
                name: "JCS",
                url: "https://github.com/sirauru",
            },
        },
    ],
};

export default function Page() {
    return (
        <>
            <JsonLd data={STRUCTURED_DATA} />
            <Dashboard />
        </>
    );
}