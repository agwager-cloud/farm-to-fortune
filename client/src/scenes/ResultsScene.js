import Phaser from "phaser";
import {
  CUSTOMER_TYPES,
  PERFORMANCE_AWARDS
} from "../config.js";
import {
  escapeHtml,
  formatMoney,
  mountUi,
  removeUi
} from "../game/dom.js";
import { gameSocket } from "../net/GameSocket.js";
import {
  attachSceneAudio,
  playEffect,
  removeSceneAudioUi
} from "../game/audio.js";
import { session } from "../state.js";

export class ResultsScene extends Phaser.Scene {
  constructor() {
    super("ResultsScene");
  }

  init(data) {
    this.results = data.results;
    this.spinTimers = [];
    this.tooltipHideTimer = null;
    if (typeof data.results?.isHost === "boolean") {
      session.isHost = data.results.isHost;
    }
  }

  create() {
    this.soundToggle = attachSceneAudio(this);
    playEffect(this, "cheer-sfx", 0.52);

    this.add.tileSprite(640, 360, 1280, 720, "grass").setTint(0x8cb779);
    this.add.image(120, 570, "tree").setScale(2);
    this.add.image(1140, 560, "market").setScale(2);

    const personal = this.results.personal;
    const topTen = this.results.leaderboard || [];
    const awardWinner = this.results.participationAward || null;
    const reputation = personal.reputation || {
      level: 0,
      bonusPercent: 0,
      label: "New Stall"
    };
    const customerStats = personal.customerOrdersCompleted || {};
    const personalAwards = personal.awards || [];

    const renderAwardButton = (awardId, extraClass = "") => {
      const award = PERFORMANCE_AWARDS[awardId];
      if (!award) return "";
      return `
        <button
          type="button"
          class="result-award-icon award-${escapeHtml(awardId)} ${extraClass}"
          data-award-title="${escapeHtml(award.label)}"
          data-award-description="${escapeHtml(award.description)}"
          aria-label="${escapeHtml(`${award.label}: ${award.description}`)}"
        >${award.icon}</button>
      `;
    };

    this.ui = mountUi(
      "game-panel results-panel",
      `
        <div class="results-heading-row">
          <div>
            <h1>Market Closed!</h1>
            <p class="subtitle">
              You finished <strong>#${personal.rank}</strong> with
              <strong>${formatMoney(personal.profit)}</strong> profit.
            </p>
          </div>
          <div class="results-rank-medal">#${personal.rank}</div>
        </div>

        <div class="results-landscape-grid">
          <section class="results-leaderboard-section">
            <div class="results-section-title results-title-with-key">
              <span>Top 10</span>
              <small>Tap or hover award icons</small>
            </div>
            <div class="results-table">
              ${topTen
                .map(
                  (entry, index) => `
                    <div class="results-row" data-player-id="${escapeHtml(entry.playerId)}">
                      <strong>${index + 1}</strong>
                      <span class="results-player-name">
                        <span class="results-player-label">${escapeHtml(entry.name)}</span>
                        <span class="results-award-icons">
                          ${(entry.awards || [])
                            .map((awardId) => renderAwardButton(awardId))
                            .join("")}
                          ${renderAwardButton("participation", "participation-award-icon")}
                        </span>
                      </span>
                      <strong>${formatMoney(entry.profit)}</strong>
                    </div>
                  `
                )
                .join("")}
            </div>
          </section>

          <aside class="results-side-section">
            <div class="status-box results-summary results-reputation-summary">
              <div class="results-reputation-heading">
                <strong>⭐ Reputation Lv${Number(reputation.level || 0)}</strong>
                <span>+${Number(reputation.bonusPercent || 0)}% payouts</span>
              </div>
              <small>${escapeHtml(reputation.label || "New Stall")} · ${Number(
                personal.ordersCompleted || 0
              )} order combo</small>
              <small>${formatMoney(
                Number(personal.reputationBonusEarned || 0)
              )} earned from reputation</small>
            </div>

            <div class="status-box results-customer-summary">
              <strong class="results-mini-title">Customers served</strong>
              <div class="results-customer-grid">
                ${Object.entries(CUSTOMER_TYPES)
                  .map(
                    ([id, customer]) => `
                      <span title="${escapeHtml(customer.bonus)}">
                        <b>${customer.icon}</b>
                        <small>${escapeHtml(customer.label)}</small>
                        <strong>${Number(customerStats[id] || 0)}</strong>
                      </span>
                    `
                  )
                  .join("")}
              </div>
            </div>

            <div class="status-box results-finance-summary">
              <span><strong>${formatMoney(personal.revenue)}</strong> revenue</span>
              <span><strong>${formatMoney(personal.expenses)}</strong> expenses</span>
              <span><strong>${Number(personal.cropsHarvested || 0)}</strong> crops</span>
              <span><strong>${Number(personal.dishesCooked || 0)}</strong> dishes</span>
            </div>

            ${
              personalAwards.length > 0
                ? `
                  <div class="status-box personal-awards-summary">
                    <strong class="results-mini-title">Your match awards</strong>
                    <div class="personal-award-icons">
                      ${personalAwards
                        .map((awardId) => renderAwardButton(awardId))
                        .join("")}
                    </div>
                  </div>
                `
                : ""
            }

            <div class="button-row results-button-row">
              ${
                session.isHost
                  ? '<button id="return-lobby" class="pixel-button" disabled>Participation Award Spin...</button>'
                  : '<button class="pixel-button" disabled>Waiting for host...</button>'
              }
            </div>
          </aside>
        </div>

        <div id="results-award-tooltip" class="results-award-tooltip" hidden>
          <strong></strong>
          <span></span>
        </div>
      `
    );

    this.returnButton = this.ui.querySelector("#return-lobby");
    this.returnButton?.addEventListener("click", () => {
      gameSocket.send({ type: "returnToLobby" });
    });

    this.setupAwardTooltips();

    if (awardWinner && topTen.length > 0) {
      this.awardUi = mountUi(
        "participation-award-overlay",
        `
          <section class="participation-spin-card" aria-live="assertive">
            <div class="participation-spin-rays" aria-hidden="true"></div>
            <div class="participation-spin-kicker">END-OF-GAME BONUS</div>
            <h2>Participation Award Spin</h2>
            <p>One connected player from the Top 10 wins the special award!</p>
            <div id="participation-spin-name" class="participation-spin-name">Get ready...</div>
            <div id="participation-spin-status" class="participation-spin-status">Spinning through the finalists...</div>
          </section>
        `
      );
      this.runParticipationSpin(topTen, awardWinner);
    } else {
      this.enableReturnButton();
    }

    this.unsubscribers = [
      gameSocket.on("roomState", (message) => {
        session.latestRoom = message.room;
        const wasHost = session.isHost;
        session.isHost = Boolean(
          message.room.players.find((player) => player.id === session.playerId)?.isHost
        );

        if (message.room.phase === "lobby") {
          this.scene.start("LobbyScene", { room: message.room });
        } else if (wasHost !== session.isHost) {
          this.scene.restart({ results: this.results });
        }
      }),
      gameSocket.on("disconnected", () => {
        this.scene.start("StartScene");
      })
    ];

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      for (const timer of this.spinTimers) clearTimeout(timer);
      clearTimeout(this.tooltipHideTimer);
      removeUi(this.awardUi);
      removeUi(this.ui);
      removeSceneAudioUi();
      for (const unsubscribe of this.unsubscribers) unsubscribe();
    });
  }

  setupAwardTooltips() {
    this.awardTooltip = this.ui?.querySelector("#results-award-tooltip");
    const buttons = this.ui?.querySelectorAll(".result-award-icon") || [];

    for (const button of buttons) {
      if (button.classList.contains("participation-award-icon")) {
        button.hidden = true;
      }

      button.addEventListener("mouseenter", () => {
        if (button.hidden) return;
        this.showAwardTooltip(button, false);
      });
      button.addEventListener("mouseleave", () => {
        if (this.awardTooltip?.dataset.pinned === "true") return;
        this.hideAwardTooltip(80);
      });
      button.addEventListener("focus", () => {
        if (button.hidden) return;
        this.showAwardTooltip(button, false);
      });
      button.addEventListener("blur", () => {
        if (this.awardTooltip?.dataset.pinned === "true") return;
        this.hideAwardTooltip(80);
      });
      button.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        if (button.hidden) return;
        const alreadyPinned =
          this.awardTooltip?.dataset.pinned === "true" &&
          this.awardTooltip?.dataset.source === button.dataset.awardTitle;
        if (alreadyPinned) {
          this.hideAwardTooltip();
          return;
        }
        this.showAwardTooltip(button, true);
      });
    }

    this.ui?.addEventListener("click", (event) => {
      if (event.target.closest?.(".result-award-icon")) return;
      this.hideAwardTooltip();
    });
  }

  showAwardTooltip(button, pinned) {
    if (!this.awardTooltip || !this.ui) return;
    clearTimeout(this.tooltipHideTimer);

    const title = button.dataset.awardTitle || "Match Award";
    const description = button.dataset.awardDescription || "";
    this.awardTooltip.querySelector("strong").textContent = title;
    this.awardTooltip.querySelector("span").textContent = description;
    this.awardTooltip.hidden = false;
    this.awardTooltip.dataset.pinned = pinned ? "true" : "false";
    this.awardTooltip.dataset.source = title;

    const panelRect = this.ui.getBoundingClientRect();
    const buttonRect = button.getBoundingClientRect();
    const tooltipWidth = Math.min(230, panelRect.width - 16);
    this.awardTooltip.style.width = `${tooltipWidth}px`;

    const desiredLeft =
      buttonRect.left - panelRect.left + buttonRect.width / 2 - tooltipWidth / 2;
    const left = Math.max(8, Math.min(panelRect.width - tooltipWidth - 8, desiredLeft));
    const tooltipHeight = this.awardTooltip.offsetHeight || 58;
    const below = buttonRect.bottom - panelRect.top + 7;
    const top =
      below + tooltipHeight <= panelRect.height - 8
        ? below
        : Math.max(8, buttonRect.top - panelRect.top - tooltipHeight - 7);

    this.awardTooltip.style.left = `${left}px`;
    this.awardTooltip.style.top = `${top}px`;
  }

  hideAwardTooltip(delay = 0) {
    clearTimeout(this.tooltipHideTimer);
    const hide = () => {
      if (!this.awardTooltip) return;
      this.awardTooltip.hidden = true;
      this.awardTooltip.dataset.pinned = "false";
      this.awardTooltip.dataset.source = "";
    };
    if (delay > 0) {
      this.tooltipHideTimer = setTimeout(hide, delay);
    } else {
      hide();
    }
  }

  runParticipationSpin(entries, winner) {
    const nameElement = this.awardUi?.querySelector("#participation-spin-name");
    const statusElement = this.awardUi?.querySelector("#participation-spin-status");
    if (!nameElement || !statusElement) {
      this.revealAwardWinner(winner);
      this.enableReturnButton();
      return;
    }

    const totalSteps = Math.max(24, entries.length * 5);
    let step = 0;

    const spin = () => {
      const entry = entries[step % entries.length];
      nameElement.textContent = entry.name;
      nameElement.classList.remove("spin-pop");
      void nameElement.offsetWidth;
      nameElement.classList.add("spin-pop");
      step += 1;

      if (step < totalSteps) {
        const progress = step / totalSteps;
        const delay = 65 + Math.round(progress * progress * 190);
        const timer = setTimeout(spin, delay);
        this.spinTimers.push(timer);
        return;
      }

      nameElement.textContent = winner.name;
      nameElement.classList.add("participation-winner-name");
      statusElement.textContent = "🌟 PARTICIPATION AWARD WINNER! 🌟";
      this.awardUi?.querySelector(".participation-spin-card")?.classList.add("winner-revealed");
      this.revealAwardWinner(winner);
      this.enableReturnButton();

      const hideTimer = setTimeout(() => {
        this.awardUi?.classList.add("participation-overlay-hide");
        const removeTimer = setTimeout(() => removeUi(this.awardUi), 500);
        this.spinTimers.push(removeTimer);
      }, 1_800);
      this.spinTimers.push(hideTimer);
    };

    const startTimer = setTimeout(spin, 650);
    this.spinTimers.push(startTimer);
  }

  revealAwardWinner(winner) {
    const rows = this.ui?.querySelectorAll(".results-row") || [];
    for (const row of rows) {
      if (row.dataset.playerId !== winner.playerId) continue;
      row.classList.add("participation-award-row");
      const badge = row.querySelector(".participation-award-icon");
      if (badge) badge.hidden = false;
      break;
    }
  }

  enableReturnButton() {
    if (!this.returnButton) return;
    this.returnButton.disabled = false;
    this.returnButton.textContent = "Return Everyone to Lobby";
  }
}
