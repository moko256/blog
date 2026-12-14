import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const pattern = ['*.{md,mdx}'];
// blog/dev is part of `astro dev`. Set BLOG_DEV_PREVIEW=1 to include it in `astro build`.
if (import.meta.env.DEV || process.env.BLOG_DEV_PREVIEW === '1') {
	pattern.push('dev/*.{md,mdx}');
}

const blog = defineCollection({
	loader: glob({ base: './blog', pattern }),
	// Type-check frontmatter using a schema
	schema: ({ image }) =>
		z.object({
			title: z.string(),
			description: z.string(),
			// Transform string to Date object
			pubDate: z.coerce.date(),
			updatedDate: z.coerce.date().optional(),
			heroImage: z.optional(image()),
		}),
});

export const collections = { blog };
