interface JsonLdProps {
    data: Record<string, unknown>;
}

/*
 * DOCU: Renders JSON-LD while escaping "<" to prevent script injection.
 * @param {Record<string, unknown>} data - Schema.org object to serialize
 * @returns {JSX.Element} - Script tag with application/ld+json content
 *
 */
export function JsonLd({ data }: JsonLdProps) {
    return (
        <script
            type="application/ld+json"
            dangerouslySetInnerHTML={{
                __html: JSON.stringify(data).replace(/</g, "\\u003c"),
            }}
        />
    );
}