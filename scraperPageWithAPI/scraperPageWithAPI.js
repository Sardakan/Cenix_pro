// scraperPageWithAPI.js

const puppeteer = require("puppeteer");
const fs = require("fs");
const path = require("path");

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function scrapeVprok(url) {
	const browser = await puppeteer.launch({
		headless: true,
		args: ["--no-sandbox", "--disable-setuid-sandbox"],
	});

	const page = await browser.newPage();

	try {
		// Переходим на страницу
		await page.goto(url, {
			waitUntil: "networkidle0",
			timeout: 30000,
		});

		// Ждём установки кук
		await sleep(5000);

		const cookies = await page.cookies();
		const xsrfCookie = cookies.find((c) => c.name === "XSRF-TOKEN");

		if (!xsrfCookie) {
			console.log("XSRF-TOKEN не найден");
			await browser.close();
			return;
		}

		const xsrfToken = decodeURIComponent(xsrfCookie.value);

		// Извлекаем categoryId из URL
		const categoryIdMatch = url.match(/\/catalog\/(\d+)\//);
		if (!categoryIdMatch) {
			console.error("Не удалось извлечь categoryId из URL");
			await browser.close();
			return;
		}
		const categoryId = categoryIdMatch[1];

		// Формируем параметры запроса
		const params = new URLSearchParams({
			sort: "popularity_desc",
			limit: 30,
			page: 1,
		}).toString();

		// Делаем запрос к API
		const result = await page.evaluate(
			async ({ apiUrl, params, xsrfToken }) => {
				const url = `${apiUrl}?${params}`;
				const res = await fetch(url, {
					method: "POST",
					headers: {
						"Content-Type": "application/json",
						"X-Xsrf-Token": xsrfToken,
					},
					body: JSON.stringify({}),
				});

				if (!res.ok) {
					return { error: res.status, text: await res.text() };
				}

				return await res.json();
			},
			{
				apiUrl: `https://www.vprok.ru/web/api/v1/catalog/category/${categoryId}`,
				params,
				xsrfToken,
			}
		);

		await browser.close();

		// Проверяем ответ
		if (result.error) {
			console.error("Ошибка API:", result.error, result.text);
			return;
		}

		// Извлекаем товары
		const products = Array.isArray(result.products) ? result.products : Array.isArray(result) ? result : [];

		if (products.length === 0) {
			console.log("Товары не найдены в ответе API");
			return;
		}

		// Форматируем вывод
		const productLines = products
			.map((p) => {
				const currentPrice = p.price || 0;
				const oldPrice = p.oldPrice > 0 ? p.oldPrice.toFixed(2) : "";
				const discount = p.discountPercent || "";

				return [
					`Название товара: ${p.name?.trim()}`,
					`Ссылка на страницу товара: https://www.vprok.ru${p.url}`,
					`Рейтинг: ${p.rating || "Нет данных"}`,
					`Количество отзывов: ${p.reviews || 0}`,
					`Цена: ${currentPrice.toFixed(2)}`,
					`Акционная цена: ${oldPrice ? currentPrice.toFixed(2) : ""}`,
					`Цена до акции: ${oldPrice}`,
					`Размер скидки: ${discount}%`,
					"",
				].join("\n");
			})
			.join("\n");

		// Сохраняем в файл
		const filePath = path.resolve(__dirname, "products-api.txt");
		fs.writeFileSync(filePath, productLines, "utf-8");

		console.log(`Данные успешно сохранены в ${filePath}`);
	} catch (error) {
		console.error("Ошибка:", error.message);
		await browser.close();
	}
}

// Запуск
const url = "https://www.vprok.ru/catalog/7382/pomidory-i-ovoschnye-nabory";
scrapeVprok(url);
