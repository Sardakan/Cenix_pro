const puppeteer = require("puppeteer");
const fs = require("fs");
const path = require("path");

// Проверка аргументов
if (process.argv.length !== 4) {
	console.error("Использование: node puppeteer.js <url> <регион>");
	process.exit(1);
}

const productUrl = process.argv[2];
const targetRegion = process.argv[3];

(async function scraperPageWithScreenshot() {
	const browser = await puppeteer.launch({
		headless: false, // Нужен, чтобы видеть действия в браузере при отладке
		defaultViewport: null,
		args: ["--lang=ru-RU", "--no-sandbox", "--disable-setuid-sandbox", "--start-maximized", "--disable-features=TranslateUI", "--disable-extensions"],
	});

	const page = await browser.newPage();
	await page.setExtraHTTPHeaders({
		"Accept-Language": "ru-RU,ru;q=0.9,en-US;q=0.8,en;q=0.7",
	});
	await page.setDefaultTimeout(60000);

	try {
		// Переход на страницу товара
		console.log("Переход на страницу товара...");
		await page.goto(productUrl, { waitUntil: "networkidle2" });

		// Ждём кнопку региона
		console.log("Ищем кнопку региона...");
		await page.waitForSelector("button.Region_region__6OUBn", { visible: true });

		await new Promise((resolve) => setTimeout(resolve, 2000)); //что бы хром рассказал мне о важности перевода сайта с русского на русский

		// Имитируем поведение пользователя
		await page.hover("button.Region_region__6OUBn");
		await page.focus("button.Region_region__6OUBn");

		// Кликаем
		await page.click("button.Region_region__6OUBn", { delay: 100 });
		console.log("Кнопка региона нажата.");

		// ДАЁМ ВРЕМЯ на открытие модалки и стабилизацию
		console.log("Даем время на открытие модалки...");
		await new Promise((resolve) => setTimeout(resolve, 2000));

		console.log(`Ищем и выбираем регион: "${targetRegion}"`);
		const clicked = await page.evaluate(function (region) {
			// Ищем кнопку с нужным текстом в теле страницы
			const buttons = Array.from(document.querySelectorAll("button"));
			const target = buttons.find(function (btn) {
				return btn.textContent.trim() === region.trim();
			});

			if (target) {
				// Имитируем реальный клик
				const event = new MouseEvent("click", {
					view: window,
					bubbles: true,
					cancelable: true,
				});
				target.dispatchEvent(event);
				return true;
			}
			return false;
		}, targetRegion);

		if (!clicked) {
			throw new Error(`Регион "${targetRegion}" не найден в списке.`);
		}

		console.log(`Регион "${targetRegion}" выбран.`);

		// Ожидание загрузки страницы
		await new Promise((resolve) => setTimeout(resolve, 3000));
		// Скролл для полной загрузки
		await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
		await new Promise((resolve) => setTimeout(resolve, 2000));
		await page.evaluate(() => window.scrollTo(0, 0));
		await new Promise((resolve) => setTimeout(resolve, 1000));

		// Делаем скриншот
		await page.screenshot({ path: "screenshot.jpg", fullPage: true });
		console.log("Скриншот сохранён: screenshot.jpg");

		// Получаем данные
		const data = await page.evaluate(function () {
			const productBlock = document.querySelector("div.ProductPage_informationBlock__vDYCH");

			const productTitle = document.querySelector("div.ProductPage_title__3hOtE");

			const priceOldText = productBlock.querySelector("span.Price_role_old__r1uT1");
			const priceNow = productBlock.querySelector("span.Price_role_discount__l_tpE");

			const priceOldPart = priceOldText.textContent.split("₽")[0]; // → "179,99 "
			const pricePart = priceNow.textContent.split("₽")[0]; // → "179,99 "

			const ratingData = productTitle.querySelector("a.ActionsRow_stars__EKt42");
			const reviewCountData = productTitle.querySelector("a.ActionsRow_reviews__AfSj_");

			const priceOld = priceOldPart ? parseFloat(priceOldPart.replace(/[^\d,]/g, "").replace(",", ".")) : null;

			const price = pricePart ? parseFloat(pricePart.replace(/[^\d,]/g, "").replace(",", ".")) : null;

			const rating = ratingData ? parseFloat(ratingData.textContent.match(/(\d+(\.\d+)?)/)?.[0]) : null;
			const reviewCount = reviewCountData ? parseFloat(reviewCountData.textContent.match(/(\d+(\.\d+)?)/)?.[0]) : null;

			return { price, priceOld, rating, reviewCount };
		});

		// Сохраняем в файл
		const content = [
			`price=${data.price ?? ""}`,
			`priceOld=${data.priceOld ?? ""}`,
			`rating=${data.rating ?? ""}`,
			`reviewCount=${data.reviewCount ?? ""}`,
		].join("\n");

		fs.writeFileSync("product.txt", content, "utf-8");
		console.log("Данные и скриншот успешно сохранены.");
	} catch (error) {
		console.error("Ошибка:", error.message);
		await page.screenshot({ path: "error.jpg" });
	} finally {
		await browser.close();
	}
})();
