/**
 * Projetos: os filtros por área, os cartões e os modais de detalhe.
 *
 * - Filtros: botões com aria-pressed (o leitor de tela anuncia "pressionado"). A contagem fica
 *   numa região role="status", que é lida em voz alta sozinha quando o texto muda.
 * - Cartões: o mesmo padrão do painel das experiências, um botão só, com a área de clique no cartão
 *   inteiro. Envolver o cartão num <button> faria o leitor de tela ler o cartão todo como nome do botão.
 * - As expectativas vêm dos YAML (ver content.ts): quais projetos existem e em quais áreas.
 */
import { test, expect, clickAt, css, focusableCount, labelled, showProject, cardByTitle } from './fixtures';
import { pages, projects, projectsIn, featuredProjects, term } from './content';

const { t } = pages[0];
// Áreas que têm pelo menos um projeto (principal ou alsoIn): cada uma vira um botão de filtro
const areas = [...new Set(projects.flatMap((p) => [p.category, ...(p.alsoIn ?? [])]))];
const sorted = (list: string[]) => [...list].sort((a, b) => a.localeCompare(b));

/**
 * Clica num filtro e espera a contagem anunciada mudar. Com a transição dos filtros (View
 * Transitions), a mudança acontece um quadro depois do clique; quando a contagem muda, os cartões
 * já estão no lugar novo (a animação é só uma foto por cima).
 */
async function filterBy(page: import('@playwright/test').Page, area: string) {
	await page.locator(`[data-project-filters] [data-filter="${area}"]`).click();
	const count = area === 'featured' ? featuredProjects.length : projectsIn(area).length;
	const label = new Intl.PluralRules('pt-BR').select(count) === 'one' ? t.projects.count.one : t.projects.count.other;
	await expect(page.locator('[data-project-count]')).toHaveText(`${count} ${label}`);
	// A troca roda dentro de uma View Transition, que aplica o filtro um pouco depois do clique. Se o
	// filtro anterior tinha a mesma contagem, o texto acima já bate antes da troca: espera os cartões
	if (area !== 'featured') await expect(page.locator(`#projects .card:not([hidden]):not([data-categories~="${area}"])`)).toHaveCount(0);
	if (area === 'featured') await expect(page.locator('#projects .card:not([hidden]):not(.featured)')).toHaveCount(0);
	await expect(page.locator('#projects .card:not([hidden])')).toHaveCount(count);
}

test.beforeEach(async ({ page }) => {
	await page.goto('/');
});

test('todos os projetos publicados aparecem, com a seção no menu', async ({ page }) => {
	await expect(page.locator('#site-nav a[href="#projects"]')).toHaveCount(1);
	await expect(page.locator('#projects .card')).toHaveCount(projects.length);
	await expect(page.locator('#projects .draft')).toHaveCount(0);
});

test('a página abre nos destaques: os outros projetos ficam nas suas áreas', async ({ page }) => {
	const filters = page.locator('[data-project-filters]');
	await expect(filters.locator('[aria-pressed="true"]')).toHaveCount(1);
	await expect(filters.locator('[data-filter="featured"]')).toHaveAttribute('aria-pressed', 'true');
	await expect(filters.locator('[data-filter="featured"]')).toHaveText(t.projects.categories.featured);
	await expect(page.locator('#projects .card:visible')).toHaveCount(featuredProjects.length);
	await expect(page.locator('#projects .card:visible:not(.featured)')).toHaveCount(0);
});

test('filtros: um por área, marcados com aria-pressed e com a contagem anunciada', async ({ page }) => {
	const filters = page.locator('[data-project-filters]');
	await expect(filters).toBeVisible();
	await expect(filters.locator('[data-filter]')).toHaveCount(areas.length + 1);

	for (const area of areas) {
		// filterBy já confere a contagem anunciada (singular ou plural)
		await filterBy(page, area);
		const expected = projectsIn(area);
		const titles = await page.locator('#projects .card:visible .card-title').allTextContents();
		expect(sorted(titles.map((s) => s.trim())), `filtro ${area}`).toEqual(sorted(expected.map((p) => p.title.pt)));
		await expect(filters.locator('[aria-pressed="true"]')).toHaveCount(1);
		await expect(filters.locator(`[data-filter="${area}"]`)).toHaveAttribute('aria-pressed', 'true');
	}

	await filterBy(page, 'featured');
	await expect(page.locator('#projects .card:visible')).toHaveCount(featuredProjects.length);
});

test('cada cartão: um só botão, clicável por inteiro, e o foco volta ao fechar', async ({ page }) => {
	// Sem rolagem suave: com o html em scroll-behavior: smooth, a rolagem que o foco devolvido ao fechar o
	// modal dispara pode seguir andando (principalmente com a máquina ocupada) e levar o cartão embora
	// no meio do clique. O teste é do clique, não da animação.
	await page.emulateMedia({ reducedMotion: 'reduce' });
	for (const project of projects.filter((p) => p.details && !p.details.draft)) {
		await showProject(page, project.slug, project.category);
		const card = cardByTitle(page, project.title.pt);
		const button = card.locator('.more');
		const dialog = page.locator(`#project-${project.slug}`);

		expect(await focusableCount(card), `${project.slug}: uma parada de Tab`).toBe(1);
		await expect(button).toHaveAccessibleName(labelled(t.projects.readMore, project.title.pt));

		await clickAt(page, card.locator('.card-title'));
		await expect(dialog).toHaveAttribute('open');
		await page.keyboard.press('Escape');
		await expect(button).toBeFocused();

		await clickAt(page, card.locator('.art'), 30, 60);
		await expect(dialog).toHaveAttribute('open');
		await page.keyboard.press('Escape');
		await expect(button).toBeFocused();
	}
});

// Hierarquia sem mudar o tamanho: o destaque tem a mesma largura dos outros (a grade fica igual em
// qualquer filtro) e se distingue pela borda ciano e pelo traço no topo
test('galeria: trabalhos principais com o mesmo tamanho e destaque na borda', async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	const card = (slug: string) => page.locator(`#projects .card:has(#project-${slug})`);
	const featured = projects.filter((p) => p.featured);
	const [regular] = projects.filter((p) => !p.featured);
	expect(featured.length, 'há trabalhos em destaque').toBeGreaterThan(0);
	// A página abre nos destaques: mede-os antes de trocar de filtro para chegar ao cartão comum
	const widths = new Map<string, number>();
	const borders = new Map<string, string>();
	for (const project of featured) {
		widths.set(project.slug, (await card(project.slug).boundingBox())!.width);
		borders.set(project.slug, await css(card(project.slug), 'border-top-color'));
	}
	await showProject(page, regular.slug, regular.category);
	const regularWidth = (await card(regular.slug).boundingBox())!.width;
	const regularBorder = await css(card(regular.slug), 'border-top-color');
	for (const project of featured) {
		expect(Math.abs(widths.get(project.slug)! - regularWidth), project.slug).toBeLessThan(1);
		expect(borders.get(project.slug), project.slug).not.toBe(regularBorder);
	}
});

// Última linha centralizada: em todo filtro, a folga à esquerda dela é igual à folga à direita
// (um cartão sozinho fica no meio; dois ficam sob os vãos dos três de cima)
for (const [device, width] of [
	['desktop', 1440],
	['tablet', 800],
] as const) {
	test(`galeria (${device}): a última linha fica centralizada em todos os filtros`, async ({ page }) => {
		await page.setViewportSize({ width, height: 900 });
		const grid = page.locator('#projects ul.grid');
		for (const filter of ['featured', ...areas]) {
			await filterBy(page, filter);
			const box = (await grid.boundingBox())!;
			const cards = await page
				.locator('#projects .card:visible')
				.evaluateAll((els) => els.map((el) => el.getBoundingClientRect()).map(({ top, left, right }) => ({ top, left, right })));
			const lastTop = Math.max(...cards.map((c) => c.top));
			const last = cards.filter((c) => Math.abs(c.top - lastTop) < 1);
			const leftGap = Math.min(...last.map((c) => c.left)) - box.x;
			const rightGap = box.x + box.width - Math.max(...last.map((c) => c.right));
			expect(Math.abs(leftGap - rightGap), `filtro ${filter}`).toBeLessThan(2);
		}
	});
}

// A transição suave dos filtros usa document.startViewTransition. O teste "espia" a função (troca
// por uma versão que conta as chamadas e chama a original) antes de a página carregar
for (const motion of ['no-preference', 'reduce'] as const) {
	test(`filtros: transição suave ${motion === 'reduce' ? 'desligada com menos movimento' : 'ligada'}`, async ({ page }) => {
		await page.emulateMedia({ reducedMotion: motion });
		await page.addInitScript(() => {
			const original = document.startViewTransition?.bind(document);
			(window as unknown as { transitions: number }).transitions = 0;
			if (original) {
				document.startViewTransition = ((update: () => void) => {
					(window as unknown as { transitions: number }).transitions++;
					return original(update);
				}) as typeof document.startViewTransition;
			}
		});
		await page.goto('/');
		await filterBy(page, areas[0]);
		const transitions = await page.evaluate(() => (window as unknown as { transitions: number }).transitions);
		expect(transitions).toBe(motion === 'reduce' ? 0 : 1);
	});
}

test('repositórios abrem em nova aba, com rel seguro', async ({ page }) => {
	for (const project of projects.filter((p) => p.repo)) {
		const link = page.locator(`#project-${project.slug} a[href="${project.repo}"]`);
		await expect(link).toHaveCount(1);
		await expect(link).toHaveAttribute('target', '_blank');
		await expect(link).toHaveAttribute('rel', /noopener/);
	}
});

test('teclado: o anel de foco envolve o cartão', async ({ page }) => {
	await page.locator('#projects .filter').last().focus();
	await page.keyboard.press('Tab');
	await expect(page.locator('#projects .card:visible').first().locator('.more')).toBeFocused();
	expect(await css(page.locator('#projects .card:visible').first(), 'outline-style')).toBe('solid');
});

test('hover levanta o cartão; a animação da ilustração fica parada fora do hover', async ({ page }) => {
	const card = page.locator('#projects .card:visible').nth(1);
	await card.hover();
	await expect.poll(() => css(card, 'transform')).not.toBe('none');
	expect(await css(page.locator('#projects .card:visible .flow').first(), 'opacity')).toBe('0');
});

for (const { path, locale } of pages) {
	test(`${path}: etiquetas de tecnologia no idioma da página`, async ({ page }) => {
		await page.goto(path);
		for (const project of projects) {
			const card = cardByTitle(page, project.title[locale]);
			const tags = (await card.locator('.stack li').allTextContents()).map((s) => s.trim());
			expect(tags, project.slug).toEqual(project.stack.map((value) => term(value, locale)));
		}
	});

	// O cartão mostra só as 5 principais; no modal, a lista completa fica nas tecnologias em detalhe,
	// sem o bloco de etiquetas soltas (seria a repetição das 5 do cartão)
	test(`${path}: modal com as tecnologias em detalhe, sem repetir as etiquetas do cartão`, async ({ page }) => {
		await page.goto(path);
		for (const project of projects.filter((p) => p.details && p.techDetails?.length)) {
			const dialog = page.locator(`#project-${project.slug}`);
			await expect(dialog.locator('.groups'), project.slug).toHaveCount(1);
			await expect(dialog.locator('.tags'), project.slug).toHaveCount(0);
		}
	});

	// O schema exige `stage` em projetos não concluídos; aqui conferimos que ele chega ao cartão e
	// ao modal, para que ninguém leia o objetivo do produto como funcionalidade pronta
	test(`${path}: estágio atual no cartão e no modal dos projetos em andamento`, async ({ page }) => {
		await page.goto(path);
		for (const project of projects) {
			const card = cardByTitle(page, project.title[locale]);
			if (!project.stage) {
				await expect(card.locator('.stage'), project.slug).toHaveCount(0);
				continue;
			}
			await expect(card.locator('.stage'), project.slug).toHaveText(project.stage[locale]);
			await expect(page.locator(`#project-${project.slug} .meta`), project.slug).toHaveText(project.stage[locale]);
		}
	});
}
