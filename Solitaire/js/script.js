"use strict";

document.addEventListener("DOMContentLoaded", () => {
  const API_BASE = "https://deckofcardsapi.com/api/deck";
  const DIFFICULTIES = {
    easy: {
      stockPairCount: 3,
      recycles: 1,
      allowUndo: true,
      allowHints: true,
      description: "クリアには山札から6枚を使います。"
    },
    normal: {
      stockPairCount: 6,
      recycles: 0,
      allowUndo: true,
      allowHints: true,
      description: "クリアには山札から12枚を使います。"
    },
    hard: {
      stockPairCount: 12,
      recycles: 0,
      allowUndo: true,
      allowHints: true,
      description: "山札24枚すべてを使う解法です。リサイクルできません。"
    },
    expert: {
      stockPairCount: 12,
      recycles: 0,
      allowUndo: false,
      allowHints: false,
      description: "山札24枚すべてを使う解法です。ヒント・やり直しは使えません。"
    }
  };
  const HISTORY_LIMIT = 100;
  const STORAGE_KEY = "emeraldPyramidBestRecord";
  const SUIT_PATHS = {
    S: "M12 2C10 6 3.5 9.5 3.5 14.5a5 5 0 0 0 8.5 3.5 5 5 0 0 1-3 4h6a5 5 0 0 1-3-4 5 5 0 0 0 8.5-3.5C20.5 9.5 14 6 12 2Z",
    H: "M12 21S3 15.5 3 9.5A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 9 2.5C21 15.5 12 21 12 21Z",
    D: "m12 2 9 10-9 10-9-10z",
    C: "M12 2a4 4 0 0 0-4 4c0 1 .4 2 .9 2.8A4.5 4.5 0 1 0 12 17a4.5 4.5 0 1 0 3.1-8.2A4 4 0 0 0 12 2Zm-1 15h2l2 5H9z"
  };
  const SUIT_NAMES = {
    S: "スペード",
    H: "ハート",
    D: "ダイヤ",
    C: "クラブ"
  };
  const ui = {
    board: document.querySelector("#pyramid-board"),
    stock: document.querySelector("#stock-pile"),
    waste: document.querySelector("#waste-pile"),
    score: document.querySelector("#score-value"),
    cardsLeft: document.querySelector("#cards-left-value"),
    timer: document.querySelector("#timer-value"),
    bottomActions: document.querySelector("#bottom-actions"),
    actionPanelToggle: document.querySelector("#action-panel-toggle"),
    recycle: document.querySelector("#recycle-button"),
    recycleCount: document.querySelector("#recycle-count"),
    undo: document.querySelector("#undo-button"),
    hint: document.querySelector("#hint-button"),
    newGame: document.querySelector("#new-game-button"),
    difficulty: document.querySelector("#difficulty-select"),
    difficultyDescription: document.querySelector("#difficulty-description"),
    loading: document.querySelector("#loading-screen"),
    status: document.querySelector("#game-status"),
    rulesDialog: document.querySelector("#rules-dialog"),
    resultDialog: document.querySelector("#result-dialog"),
    bestScore: document.querySelector("#best-score-value"),
    celebration: document.querySelector("#celebration")
  };

  let state = null;
  let history = [];
  let startedAt = 0;
  let timerInterval = null;
  let statusTimeout = null;
  let hintTimeout = null;
  let isLoading = false;
  let isAnimating = false;
  let bestRecord = readBestRecord();

  function readBestRecord() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
      if (saved && Number.isFinite(saved.score) && Number.isFinite(saved.time)) {
        return { score: saved.score, time: saved.time };
      }
    } catch (error) {
      console.warn("ベスト記録を読み込めませんでした。", error);
    }
    return { score: 0, time: 0 };
  }

  function saveBestRecord() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(bestRecord));
    } catch (error) {
      console.error("ベスト記録を保存できませんでした。", error);
    }
  }

  function formatTime(totalSeconds) {
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }

  function getElapsedSeconds() {
    if (!startedAt) return 0;
    return Math.max(0, Math.floor((Date.now() - startedAt) / 1000));
  }

  function updateTimer() {
    ui.timer.textContent = formatTime(getElapsedSeconds());
  }

  function showStatus(message, duration = 2600) {
    window.clearTimeout(statusTimeout);
    ui.status.textContent = message;
    ui.status.classList.add("is-visible");
    statusTimeout = window.setTimeout(() => {
      ui.status.classList.remove("is-visible");
    }, duration);
  }

  function setLoading(loading) {
    isLoading = loading;
    ui.loading.hidden = !loading;
    ui.newGame.disabled = loading;
    ui.difficulty.disabled = loading;
    ui.hint.disabled = loading || !state.difficulty.allowHints;
    ui.undo.disabled = loading || !state.difficulty.allowUndo || history.length === 0;
    ui.recycle.disabled = loading || !canRecycle();
  }

  function setActionPanelOpen(open) {
    const isMobile = window.matchMedia("(max-width: 768px)").matches;
    const expanded = isMobile && open;
    ui.bottomActions.classList.toggle("is-open", expanded);
    ui.bottomActions.setAttribute("aria-hidden", String(isMobile && !expanded));
    ui.actionPanelToggle.setAttribute("aria-expanded", String(expanded));
    ui.actionPanelToggle.setAttribute(
      "aria-label",
      expanded ? "ゲーム中の操作を隠す" : "ゲーム中の操作を表示"
    );
  }

  function parseCard(apiCard, index) {
    const code = typeof apiCard.code === "string" ? apiCard.code : "";
    const rankCode = code.slice(0, -1);
    const suitCode = code.slice(-1);
    const rankLabels = {
      ACE: "A",
      JACK: "J",
      QUEEN: "Q",
      KING: "K"
    };
    const apiValue = String(apiCard.value || "").toUpperCase();
    const valueFromApi = Number.parseInt(apiValue, 10);
    const valueFromCode = Number.parseInt(rankCode, 10);
    const rank = Number.isFinite(valueFromApi)
      ? valueFromApi
      : Number.isFinite(valueFromCode)
        ? valueFromCode
        : ({ ACE: 1, JACK: 11, QUEEN: 12, KING: 13 }[apiValue] || 0);
    const rankLabel = rankLabels[apiValue] || (rank === 10 ? "10" : String(rank));
    const safeImage = typeof apiCard.image === "string" && apiCard.image.startsWith("https://")
      ? apiCard.image
      : "";

    if (!SUIT_PATHS[suitCode] || rank < 1 || rank > 13) {
      throw new Error(`不正なカードデータです: ${code || index}`);
    }

    return {
      id: `api-${index}-${code}`,
      code,
      rank,
      rankLabel,
      suitCode,
      image: safeImage
    };
  }

  async function fetchApiDeck() {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 10000);
    try {
      const deckResponse = await fetch(`${API_BASE}/new/shuffle/?deck_count=1`, {
        signal: controller.signal
      });
      if (!deckResponse.ok) {
        throw new Error(`デッキを作成できませんでした (${deckResponse.status})`);
      }

      const deckData = await deckResponse.json();
      if (!deckData.success || typeof deckData.deck_id !== "string") {
        throw new Error("Deck of Cards APIから有効なデッキIDが返されませんでした。");
      }

      const drawResponse = await fetch(`${API_BASE}/${encodeURIComponent(deckData.deck_id)}/draw/?count=52`, {
        signal: controller.signal
      });
      if (!drawResponse.ok) {
        throw new Error(`カードを取得できませんでした (${drawResponse.status})`);
      }

      const drawData = await drawResponse.json();
      if (!drawData.success || !Array.isArray(drawData.cards) || drawData.cards.length !== 52) {
        throw new Error("APIから52枚のカードを取得できませんでした。");
      }

      return drawData.cards.map(parseCard);
    } finally {
      window.clearTimeout(timeout);
    }
  }

  function shuffle(cards) {
    const shuffled = cards.slice();
    for (let index = shuffled.length - 1; index > 0; index -= 1) {
      const swapIndex = Math.floor(Math.random() * (index + 1));
      [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
    }
    return shuffled;
  }

  function createLocalDeck() {
    const rankInfo = [
      { code: "A", label: "A", value: 1 },
      { code: "2", label: "2", value: 2 },
      { code: "3", label: "3", value: 3 },
      { code: "4", label: "4", value: 4 },
      { code: "5", label: "5", value: 5 },
      { code: "6", label: "6", value: 6 },
      { code: "7", label: "7", value: 7 },
      { code: "8", label: "8", value: 8 },
      { code: "9", label: "9", value: 9 },
      { code: "0", label: "10", value: 10 },
      { code: "J", label: "J", value: 11 },
      { code: "Q", label: "Q", value: 12 },
      { code: "K", label: "K", value: 13 }
    ];
    const deck = [];

    Object.keys(SUIT_PATHS).forEach((suitCode) => {
      rankInfo.forEach((rank) => {
        const code = `${rank.code}${suitCode}`;
        deck.push({
          id: `local-${code}`,
          code,
          rank: rank.value,
          rankLabel: rank.label,
          suitCode,
          image: ""
        });
      });
    });

    return shuffle(deck);
  }

  function arrangeSolvableDeck(deck, difficulty) {
    const cardsByRank = new Map();
    for (let rank = 1; rank <= 13; rank += 1) {
      cardsByRank.set(rank, []);
    }
    deck.forEach((card) => cardsByRank.get(card.rank).push(card));

    if (deck.length !== 52 || Array.from(cardsByRank.values()).some((cards) => cards.length !== 4)) {
      throw new Error("クリア可能な配札を作成するには、各ランク4枚の52枚デッキが必要です。");
    }

    const complementaryPairs = [];
    for (let rank = 1; rank <= 6; rank += 1) {
      complementaryPairs.push([rank, 13 - rank], [rank, 13 - rank]);
    }
    const pairOrder = shuffle(complementaryPairs);
    const pyramidRows = Array.from({ length: 7 }, () => []);
    const pyramidCardIds = new Set();
    const pairSlots = [];
    let pairIndex = 0;

    for (let row = 6; row >= 0; row -= 1) {
      const rowCards = Array(row + 1);
      let column = 0;
      while (column + 1 < rowCards.length) {
        const [firstRank, secondRank] = pairOrder[pairIndex];
        const firstCard = cardsByRank.get(firstRank).pop();
        const secondCard = cardsByRank.get(secondRank).pop();
        rowCards[column] = firstCard;
        rowCards[column + 1] = secondCard;
        pyramidCardIds.add(firstCard.id);
        pyramidCardIds.add(secondCard.id);
        pairSlots.push({ row, column, firstRank, secondRank });
        pairIndex += 1;
        column += 2;
      }

      if (column < rowCards.length) {
        const king = cardsByRank.get(13).pop();
        rowCards[column] = king;
        pyramidCardIds.add(king.id);
      }
      pyramidRows[row] = rowCards;
    }

    const stock = deck.filter((card) => !pyramidCardIds.has(card.id));
    const forcedSlots = pairSlots.slice(0, difficulty.stockPairCount);
    if (forcedSlots.length !== difficulty.stockPairCount) {
      throw new Error("難易度に必要なカードの組み合わせを作成できませんでした。");
    }

    const replacementRanks = shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])
      .slice(0, difficulty.stockPairCount);
    const forcedPairs = forcedSlots.map((slot, index) => {
      const replacementRank = replacementRanks[index];
      const replacementIndex = stock.findIndex((card) => card.rank === replacementRank);
      if (replacementIndex === -1) {
        throw new Error("難易度に必要な山札カードが見つかりませんでした。");
      }

      const replacementCard = stock.splice(replacementIndex, 1)[0];
      const originalCard = pyramidRows[slot.row][slot.column + 1];
      pyramidRows[slot.row][slot.column + 1] = replacementCard;
      stock.push(originalCard);
      return { originalCard, replacementCard };
    });

    const stockDrawOrder = [];
    const reservedStockIds = new Set(forcedPairs.map((pair) => pair.originalCard.id));
    forcedPairs.forEach(({ originalCard, replacementCard }) => {
      stockDrawOrder.push(originalCard);
      const complementRank = 13 - replacementCard.rank;
      const matchingCard = stock.find((card) =>
        card.rank === complementRank && !reservedStockIds.has(card.id)
      );
      if (!matchingCard) {
        throw new Error("クリア手順に必要な山札カードが見つかりませんでした。");
      }
      reservedStockIds.add(matchingCard.id);
      stockDrawOrder.push(matchingCard);
    });

    const remainingStock = stock.filter((card) => !reservedStockIds.has(card.id));
    return pyramidRows.flat().concat(remainingStock, stockDrawOrder.reverse());
  }

  function createGame(deck, difficulty) {
    const pyramid = [];
    for (let row = 0; row < 7; row += 1) {
      for (let column = 0; column <= row; column += 1) {
        pyramid.push({
          row,
          column,
          card: deck[pyramid.length],
          removed: false
        });
      }
    }
    return {
      pyramid,
      stock: deck.slice(28),
      waste: [],
      score: 0,
      recyclesLeft: difficulty.recycles,
      difficulty
    };
  }

  function snapshotState() {
    return {
      pyramid: state.pyramid.map((entry) => ({ ...entry })),
      stock: state.stock.slice(),
      waste: state.waste.slice(),
      score: state.score,
      recyclesLeft: state.recyclesLeft,
      difficulty: state.difficulty
    };
  }

  function saveHistory() {
    if (!state.difficulty.allowUndo) return;
    history.push(snapshotState());
    if (history.length > HISTORY_LIMIT) history.shift();
    ui.undo.disabled = !state.difficulty.allowUndo;
  }

  function restorePreviousMove() {
    if (isLoading || isAnimating || !state.difficulty.allowUndo || history.length === 0) return;
    state = history.pop();
    clearHint();
    renderBoard();
    updateStats();
    showStatus("直前の操作を戻しました。");
  }

  function findPyramidEntry(cardId) {
    return state.pyramid.find((entry) => entry.card.id === cardId && !entry.removed);
  }

  function getWasteCard(cardId) {
    const topCard = state.waste[state.waste.length - 1];
    return topCard && topCard.id === cardId ? topCard : null;
  }

  function isExposed(entry) {
    if (!entry || entry.removed) return false;
    if (entry.row === 6) return true;
    const lowerLeft = state.pyramid.find((item) =>
      item.row === entry.row + 1 && item.column === entry.column
    );
    const lowerRight = state.pyramid.find((item) =>
      item.row === entry.row + 1 && item.column === entry.column + 1
    );
    return Boolean(lowerLeft && lowerRight && lowerLeft.removed && lowerRight.removed);
  }

  function getPlayablePyramidEntries() {
    return state.pyramid.filter(isExposed);
  }

  function createSuitIcon(suitCode, classNames) {
    const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    classNames.split(" ").forEach((className) => icon.classList.add(className));
    icon.setAttribute("viewBox", "0 0 24 24");
    icon.setAttribute("aria-hidden", "true");
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", SUIT_PATHS[suitCode]);
    icon.append(path);
    return icon;
  }

  function createCardButton(card, zone, covered = false) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "playing-card";
    button.dataset.cardId = card.id;
    button.dataset.zone = zone;
    button.setAttribute("aria-label", `${card.rankLabel}の${SUIT_NAMES[card.suitCode]}のカード`);
    button.setAttribute("aria-pressed", "false");

    if (covered) {
      button.classList.add("is-covered");
      button.disabled = true;
      button.setAttribute("aria-label", `${card.rankLabel}の${SUIT_NAMES[card.suitCode]}のカード（上にカードが重なっています）`);
    }

    const colorClass = card.suitCode === "H" || card.suitCode === "D" ? "suit-red" : "suit-black";
    const topCorner = document.createElement("span");
    topCorner.className = `card-corner ${colorClass}`;
    const topRank = document.createElement("span");
    topRank.className = "card-rank";
    topRank.textContent = card.rankLabel;
    const topSuit = createSuitIcon(card.suitCode, `card-suit-small ${colorClass}`);
    topCorner.append(topRank, topSuit);

    const centerSuit = createSuitIcon(card.suitCode, `card-center-suit ${colorClass}`);

    const bottomCorner = document.createElement("span");
    bottomCorner.className = `card-corner card-corner-bottom ${colorClass}`;
    const bottomRank = document.createElement("span");
    bottomRank.className = "card-rank";
    bottomRank.textContent = card.rankLabel;
    const bottomSuit = createSuitIcon(card.suitCode, `card-suit-small ${colorClass}`);
    bottomCorner.append(bottomRank, bottomSuit);
    button.append(topCorner, centerSuit, bottomCorner);

    if (card.image) {
      const image = document.createElement("img");
      button.classList.add("has-api-image");
      image.className = "card-api-image";
      image.src = card.image;
      image.alt = `${card.rankLabel}の${SUIT_NAMES[card.suitCode]}のカード`;
      image.loading = "lazy";
      image.addEventListener("error", () => {
        image.remove();
        button.classList.remove("has-api-image");
      }, { once: true });
      button.append(image);
    }

    return button;
  }

  function createCardBack() {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "playing-card card-back";
    button.dataset.action = "draw";
    button.setAttribute("aria-label", `山札をめくる。残り${state.stock.length}枚`);
    const mark = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    mark.classList.add("card-back-mark");
    mark.setAttribute("viewBox", "0 0 24 24");
    mark.setAttribute("aria-hidden", "true");
    const diamond = document.createElementNS("http://www.w3.org/2000/svg", "path");
    diamond.setAttribute("d", "m12 3 8 9-8 9-8-9z");
    mark.append(diamond);
    button.append(mark);
    return button;
  }

  function renderBoard() {
    ui.board.replaceChildren();

    for (let row = 0; row < 7; row += 1) {
      const rowElement = document.createElement("div");
      rowElement.className = "pyramid-row";
      rowElement.dataset.row = String(row);

      state.pyramid.filter((entry) => entry.row === row).forEach((entry) => {
        if (entry.removed) {
          const placeholder = document.createElement("span");
          placeholder.className = "card-placeholder is-empty";
          placeholder.setAttribute("aria-hidden", "true");
          rowElement.append(placeholder);
          return;
        }

        const covered = !isExposed(entry);
        const cardButton = createCardButton(entry.card, "pyramid", covered);
        if (!covered) cardButton.classList.add("is-playable");
        if (state.selected && state.selected.id === entry.card.id) {
          cardButton.classList.add("is-selected");
          cardButton.setAttribute("aria-pressed", "true");
        }
        rowElement.append(cardButton);
      });
      ui.board.append(rowElement);
    }

    ui.stock.replaceChildren();
    if (state.stock.length > 0) {
      ui.stock.append(createCardBack());
    } else {
      const placeholder = document.createElement("span");
      placeholder.className = "card-placeholder";
      placeholder.setAttribute("aria-label", "山札は空です");
      ui.stock.append(placeholder);
    }

    ui.waste.replaceChildren();
    const underCards = state.waste.slice(-3, -1);
    underCards.forEach((card, index) => {
      const underCard = createCardButton(card, "waste", true);
      underCard.classList.add("waste-under");
      if (index === 0) underCard.classList.add("waste-under-second");
      ui.waste.append(underCard);
    });
    const wasteTop = state.waste[state.waste.length - 1];
    if (wasteTop) {
      const wasteButton = createCardButton(wasteTop, "waste");
      if (state.selected && state.selected.id === wasteTop.id) {
        wasteButton.classList.add("is-selected");
        wasteButton.setAttribute("aria-pressed", "true");
      }
      ui.waste.append(wasteButton);
    } else {
      const placeholder = document.createElement("span");
      placeholder.className = "card-placeholder";
      placeholder.setAttribute("aria-label", "捨て札はありません");
      ui.waste.append(placeholder);
    }

    ui.recycle.disabled = isLoading || !canRecycle();
    ui.recycleCount.textContent = `残り${state.recyclesLeft}回`;
    ui.undo.disabled = isLoading || !state.difficulty.allowUndo || history.length === 0;
  }

  function updateStats() {
    const removedCount = state.pyramid.filter((entry) => entry.removed).length;
    const remainingPyramid = state.pyramid.length - removedCount;
    const cardsLeft = remainingPyramid + state.waste.length + state.stock.length;
    ui.score.textContent = String(state.score);
    ui.cardsLeft.textContent = String(cardsLeft);
    ui.timer.textContent = formatTime(getElapsedSeconds());
    ui.bestScore.textContent = bestRecord.score > 0 ? String(bestRecord.score) : "—";
    ui.recycleCount.textContent = `残り${state.recyclesLeft}回`;
    ui.undo.disabled = isLoading || !state.difficulty.allowUndo || history.length === 0;
    ui.hint.disabled = isLoading || !state.difficulty.allowHints;
    ui.recycle.disabled = isLoading || !canRecycle();
  }

  function canRecycle() {
    return Boolean(state && state.stock.length === 0 && state.waste.length > 0 && state.recyclesLeft > 0);
  }

  function getMovesAvailable() {
    const exposed = getPlayablePyramidEntries();
    const moves = [];

    exposed.forEach((entry) => {
      if (entry.card.rank === 13) {
        moves.push([{ id: entry.card.id, zone: "pyramid" }]);
      }
    });

    for (let first = 0; first < exposed.length; first += 1) {
      for (let second = first + 1; second < exposed.length; second += 1) {
        if (exposed[first].card.rank + exposed[second].card.rank === 13) {
          moves.push([
            { id: exposed[first].card.id, zone: "pyramid" },
            { id: exposed[second].card.id, zone: "pyramid" }
          ]);
        }
      }
    }

    const wasteTop = state.waste[state.waste.length - 1];
    if (wasteTop) {
      if (wasteTop.rank === 13) {
        moves.push([{ id: wasteTop.id, zone: "waste" }]);
      }
      exposed.forEach((entry) => {
        if (wasteTop.rank + entry.card.rank === 13) {
          moves.push([
            { id: wasteTop.id, zone: "waste" },
            { id: entry.card.id, zone: "pyramid" }
          ]);
        }
      });
    }

    return moves;
  }

  function clearHint() {
    window.clearTimeout(hintTimeout);
    document.querySelectorAll(".playing-card.is-hinted").forEach((card) => {
      card.classList.remove("is-hinted");
    });
  }

  function showHint() {
    if (isLoading || isAnimating || !state.difficulty.allowHints) return;
    clearHint();
    const moves = getMovesAvailable();
    if (moves.length === 0) {
      if (state.stock.length > 0) {
        showStatus("今は消せる組み合わせがありません。山札をめくってみましょう。");
      } else if (canRecycle()) {
        showStatus("消せるカードがありません。捨て札をリサイクルできます。");
      } else {
        showStatus("消せるカードがありません。");
      }
      return;
    }

    const highlightedIds = new Set(moves[0].map((card) => card.id));
    document.querySelectorAll(".playing-card[data-card-id]").forEach((element) => {
      if (highlightedIds.has(element.dataset.cardId)) {
        element.classList.add("is-hinted");
      }
    });
    showStatus(moves[0].length === 1 ? "光っているカードを選んでください。" : "光っているカードの組み合わせを選んでください。");
    hintTimeout = window.setTimeout(clearHint, 3200);
  }

  function getCardTarget(cardId, zone) {
    if (zone === "pyramid") {
      const entry = findPyramidEntry(cardId);
      return entry && isExposed(entry) ? { card: entry.card, entry, zone } : null;
    }
    if (zone === "waste") {
      const card = getWasteCard(cardId);
      return card ? { card, zone } : null;
    }
    return null;
  }

  function beginRemoval(targets) {
    if (isLoading || isAnimating || !targets.length) return;

    saveHistory();
    clearHint();
    state.selected = null;
    state.score += targets.length === 1 ? 50 : 100;
    isAnimating = true;
    const targetIds = new Set(targets.map((target) => target.card.id));
    document.querySelectorAll(".playing-card[data-card-id]").forEach((element) => {
      if (targetIds.has(element.dataset.cardId)) element.classList.add("is-removing");
    });
    ui.undo.disabled = true;

    window.setTimeout(() => {
      targets.forEach((target) => {
        if (target.zone === "pyramid") {
          const entry = findPyramidEntry(target.card.id);
          if (entry) entry.removed = true;
        } else {
          const wasteIndex = state.waste.findIndex((card) => card.id === target.card.id);
          if (wasteIndex !== -1) state.waste.splice(wasteIndex, 1);
        }
      });
      isAnimating = false;
      renderBoard();
      updateStats();
      checkGameEnd();
    }, 430);
  }

  function handleCardSelection(cardId, zone) {
    if (isLoading || isAnimating) return;
    const target = getCardTarget(cardId, zone);
    if (!target) return;

    if (target.card.rank === 13) {
      beginRemoval([target]);
      return;
    }

    if (!state.selected) {
      state.selected = { id: cardId, zone };
      renderBoard();
      return;
    }

    if (state.selected.id === cardId) {
      state.selected = null;
      renderBoard();
      return;
    }

    const firstTarget = getCardTarget(state.selected.id, state.selected.zone);
    if (firstTarget && firstTarget.card.rank + target.card.rank === 13) {
      beginRemoval([firstTarget, target]);
      return;
    }

    state.selected = { id: cardId, zone };
    renderBoard();
  }

  function drawStockCard() {
    if (isLoading || isAnimating || state.stock.length === 0) return;
    saveHistory();
    state.selected = null;
    state.waste.push(state.stock.pop());
    renderBoard();
    const arrivingCard = ui.waste.lastElementChild;
    if (arrivingCard && arrivingCard.classList.contains("playing-card")) {
      arrivingCard.classList.add("card-entering");
    }
    updateStats();
    checkGameEnd();
  }

  function recycleWaste() {
    if (isLoading || isAnimating || !canRecycle()) return;
    saveHistory();
    state.selected = null;
    state.stock = shuffle(state.waste);
    state.waste = [];
    state.recyclesLeft -= 1;
    renderBoard();
    const arrivingStockCard = ui.stock.querySelector(".card-back");
    if (arrivingStockCard) arrivingStockCard.classList.add("card-entering");
    updateStats();
    showStatus(`捨て札を山札に戻しました。残り${state.recyclesLeft}回です。`);
    checkGameEnd();
  }

  function checkGameEnd() {
    const remainingPyramid = state.pyramid.some((entry) => !entry.removed);
    if (!remainingPyramid) {
      finishGame(true);
      return;
    }
    if (state.stock.length === 0 && !canRecycle() && getMovesAvailable().length === 0) {
      finishGame(false);
    }
  }

  function finishGame(won) {
    window.clearInterval(timerInterval);
    const elapsed = getElapsedSeconds();
    if (won) {
      const isBetterScore = state.score > bestRecord.score;
      const isFasterTie = state.score === bestRecord.score && (!bestRecord.time || elapsed < bestRecord.time);
      if (isBetterScore || isFasterTie) {
        bestRecord = { score: state.score, time: elapsed };
        saveBestRecord();
      }
      ui.resultDialog.classList.remove("is-game-over");
      ui.resultDialog.querySelector("#result-kicker").textContent = "おめでとうございます";
      ui.resultDialog.querySelector("#result-title").textContent = "クリア！";
      ui.resultDialog.querySelector("#result-description").textContent = "見事なプレイでした。ピラミッドをすべて崩しました。";
      ui.celebration.hidden = false;
      window.setTimeout(() => {
        ui.celebration.hidden = true;
      }, 4200);
    } else {
      ui.resultDialog.classList.add("is-game-over");
      ui.resultDialog.querySelector("#result-kicker").textContent = "手詰まりです";
      ui.resultDialog.querySelector("#result-title").textContent = "ゲームオーバー";
      ui.resultDialog.querySelector("#result-description").textContent = "使えるカードがなくなりました。もう一度挑戦しますか？";
    }

    document.querySelector("#final-score").textContent = String(state.score);
    document.querySelector("#final-time").textContent = formatTime(elapsed);
    document.querySelector("#result-best-score").textContent = bestRecord.score > 0 ? String(bestRecord.score) : "—";
    document.querySelector("#result-best-time").textContent = bestRecord.time > 0 ? formatTime(bestRecord.time) : "—";
    updateStats();
    if (!ui.resultDialog.open) ui.resultDialog.showModal();
  }

  async function startNewGame() {
    if (isLoading) return;
    window.clearInterval(timerInterval);
    clearHint();
    if (ui.resultDialog.open) ui.resultDialog.close();
    ui.celebration.hidden = true;
    history = [];
    const difficulty = DIFFICULTIES[ui.difficulty.value];
    state = createGame(arrangeSolvableDeck(createLocalDeck(), difficulty), difficulty);
    state.selected = null;
    startedAt = 0;
    isAnimating = false;
    renderBoard();
    updateStats();
    setLoading(true);
    showStatus("カードを準備しています。", 10000);

    try {
      const apiDeck = await fetchApiDeck();
      state = createGame(arrangeSolvableDeck(apiDeck, difficulty), difficulty);
      showStatus("新しいゲームを開始します。");
    } catch (error) {
      state = createGame(arrangeSolvableDeck(createLocalDeck(), difficulty), difficulty);
      showStatus("通信できないため、手元の52枚でゲームを開始します。", 5000);
      console.warn("Deck of Cards APIを利用できません。ローカルデッキに切り替えます。", error);
    }

    state.selected = null;
    history = [];
    startedAt = Date.now();
    setLoading(false);
    renderBoard();
    updateStats();
    timerInterval = window.setInterval(updateTimer, 1000);
  }

  ui.board.addEventListener("click", (event) => {
    const cardButton = event.target.closest(".playing-card");
    if (!cardButton || !ui.board.contains(cardButton)) return;
    handleCardSelection(cardButton.dataset.cardId, cardButton.dataset.zone);
  });

  ui.stock.addEventListener("click", (event) => {
    if (event.target.closest("[data-action='draw']")) drawStockCard();
  });

  ui.waste.addEventListener("click", (event) => {
    const cardButton = event.target.closest(".playing-card[data-card-id]");
    if (cardButton) handleCardSelection(cardButton.dataset.cardId, "waste");
  });

  ui.undo.addEventListener("click", restorePreviousMove);
  ui.hint.addEventListener("click", showHint);
  ui.newGame.addEventListener("click", startNewGame);
  ui.actionPanelToggle.addEventListener("click", () => {
    setActionPanelOpen(!ui.bottomActions.classList.contains("is-open"));
  });
  ui.bottomActions.addEventListener("click", (event) => {
    if (event.target.closest(".bottom-action-button")) setActionPanelOpen(false);
  });
  window.addEventListener("resize", () => setActionPanelOpen(false));
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && ui.bottomActions.classList.contains("is-open")) {
      setActionPanelOpen(false);
    }
  });
  ui.difficulty.addEventListener("change", () => {
    ui.difficultyDescription.textContent = DIFFICULTIES[ui.difficulty.value].description;
    startNewGame();
  });
  ui.recycle.addEventListener("click", recycleWaste);
  document.querySelector("#rules-button").addEventListener("click", () => ui.rulesDialog.showModal());
  document.querySelectorAll("[data-close-dialog]").forEach((button) => {
    button.addEventListener("click", () => {
      const dialog = document.getElementById(button.dataset.closeDialog);
      if (dialog && dialog.open) dialog.close();
    });
  });
  document.querySelector("#result-new-game-button").addEventListener("click", startNewGame);

  bestRecord = readBestRecord();
  ui.bestScore.textContent = bestRecord.score > 0 ? String(bestRecord.score) : "—";
  setActionPanelOpen(false);
  startNewGame();
});
