"use strict";

document.addEventListener("DOMContentLoaded", () => {
  const apiUrl = "https://jsonplaceholder.typicode.com/posts?_limit=12";
  const colors = ["イエベ春", "ブルベ夏", "イエベ秋", "ブルベ冬"];
  const categories = ["リップ", "アイシャドウ", "チーク", "ベースメイク"];
  const itemNames = [
    "ピーチグロウ リップカラー",
    "ミストブルーム アイパレット",
    "テラコッタベール チーク",
    "シルキーフィット ベース",
    "コーラルシアー ティント",
    "ラベンダーモーヴ アイカラー",
    "ウォームローズ リップバーム",
    "クリアスキン トーンベース",
    "サンセットブラウン パレット",
    "ベリーピンク リップカラー",
    "ソフトアプリコット チーク",
    "クールプラム グロス"
  ];
  const list = document.querySelector("#cosme-list");
  const template = document.querySelector("#cosme-card-template");
  const count = document.querySelector("#result-count");
  const loadingMessage = document.querySelector("#loading-message");
  const errorMessage = document.querySelector("#error-message");
  const emptyMessage = document.querySelector("#empty-message");
  const searchInput = document.querySelector("#cosme-search");
  const retryButton = document.querySelector("#retry-button");
  const filterButtons = Array.from(document.querySelectorAll(".filter-button"));
  const faqButtons = Array.from(document.querySelectorAll(".faq-question"));
  let cosmetics = [];
  let activeColor = "all";

  function mapApiDataToCosmetics(posts) {
    return posts.map((post, index) => ({
      id: post.id,
      name: itemNames[index % itemNames.length],
      category: categories[index % categories.length],
      color: colors[index % colors.length],
      description: typeof post.body === "string" ? post.body : ""
    }));
  }

  function createCosmeCard(cosme) {
    const card = template.content.firstElementChild.cloneNode(true);
    const category = card.querySelector(".category-label");
    const color = card.querySelector(".card-color");

    card.dataset.id = String(cosme.id);
    category.textContent = cosme.category;
    color.textContent = cosme.color;
    color.dataset.color = cosme.color;
    card.querySelector(".card-title").textContent = cosme.name;
    card.querySelector(".card-description").textContent = cosme.description;
    return card;
  }

  function renderCosmetics() {
    const keyword = searchInput.value.trim().toLocaleLowerCase("ja");
    const filtered = cosmetics.filter((cosme) => {
      const matchesColor = activeColor === "all" || cosme.color === activeColor;
      const searchableText = `${cosme.name} ${cosme.description}`.toLocaleLowerCase("ja");
      return matchesColor && searchableText.includes(keyword);
    });

    list.replaceChildren(...filtered.map(createCosmeCard));
    count.textContent = `${filtered.length}件のアイテム`;
    emptyMessage.hidden = filtered.length !== 0;
  }

  async function loadCosmetics() {
    loadingMessage.hidden = false;
    errorMessage.hidden = true;
    emptyMessage.hidden = true;
    list.setAttribute("aria-busy", "true");
    list.replaceChildren();
    count.textContent = "コスメを読み込んでいます…";

    try {
      const response = await fetch(apiUrl);
      if (!response.ok) {
        throw new Error(`API request failed: ${response.status}`);
      }

      const posts = await response.json();
      if (!Array.isArray(posts) || posts.length === 0) {
        throw new Error("API response did not contain any posts.");
      }

      cosmetics = mapApiDataToCosmetics(posts);
      loadingMessage.hidden = true;
      list.setAttribute("aria-busy", "false");
      renderCosmetics();
    } catch (error) {
      loadingMessage.hidden = true;
      list.setAttribute("aria-busy", "false");
      count.textContent = "コスメ情報を表示できません";
      errorMessage.hidden = false;
      console.error("コスメ情報の取得に失敗しました。", error);
    }
  }

  filterButtons.forEach((button) => {
    button.addEventListener("click", () => {
      activeColor = button.dataset.color;
      filterButtons.forEach((filterButton) => {
        const isActive = filterButton === button;
        filterButton.classList.toggle("is-active", isActive);
        filterButton.setAttribute("aria-pressed", String(isActive));
      });
      renderCosmetics();
    });
  });

  searchInput.addEventListener("input", renderCosmetics);
  retryButton.addEventListener("click", loadCosmetics);

  faqButtons.forEach((button) => {
    button.addEventListener("click", () => {
      const isExpanded = button.getAttribute("aria-expanded") === "true";
      const answer = document.getElementById(button.getAttribute("aria-controls"));
      button.setAttribute("aria-expanded", String(!isExpanded));
      answer.setAttribute("aria-hidden", String(isExpanded));
      answer.classList.toggle("is-open", !isExpanded);
    });
  });

  document.querySelector("#current-year").textContent = String(new Date().getFullYear());
  loadCosmetics();
});
