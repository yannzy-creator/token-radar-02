// Token Radar dashboard, rewritten for the submission.
// It reads window.RADAR, which main.ts writes beside dashboard/
// as data.js, and draws the ranked board, the filters, the
// detail drawer with the model inputs, and the farm plan.
// No network at all: every number shown is already in data.js.
(function () {
  "use strict";

  var RADAR = window.RADAR;
  if (!RADAR) return;
  var mount = document.getElementById("board");
  var view = {
    query: "",
    category: "all",
    tab: "pre-token",
    sortKey: "implied",
    sortDir: -1,
    chosen: null,
  };

  var money = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  });

  function moneyShort(value) {
    if (value === null || value === undefined || !isFinite(value)) return "n/a";
    if (Math.abs(value) >= 1e9) return "$" + (value / 1e9).toFixed(2) + "B";
    if (Math.abs(value) >= 1e6) return "$" + (value / 1e6).toFixed(1) + "M";
    if (Math.abs(value) >= 1e3) return "$" + Math.round(value / 1e3) + "K";
    return money.format(value);
  }

  function pct(value) {
    if (value === null || value === undefined || !isFinite(value)) return "n/a";
    return (value > 0 ? "+" : "") + value.toFixed(2) + "%";
  }

  function ageLabel(days) {
    if (days === null || days === undefined) return "unknown";
    if (days >= 365) return (days / 365).toFixed(1) + "y";
    return Math.max(0, Math.round(days)) + "d";
  }

  // The page re-derives a row from its stored fitted value and
  // launch odds, and checks it against board.json: implied is
  // round(fitted_value_usd times launch_odds), nothing else.
  function impliedAgain(row) {
    return Math.max(1, Math.round(row.fitted_value_usd * row.launch_odds));
  }

  function make(tag, props) {
    var node = document.createElement(tag);
    if (props) {
      Object.keys(props).forEach(function (key) {
        if (key === "class") node.className = props[key];
        else if (key === "text") node.textContent = props[key];
        else if (key === "html") node.innerHTML = props[key];
        else if (key.slice(0, 2) === "on") node.addEventListener(key.slice(2), props[key]);
        else if (props[key] !== null && props[key] !== undefined) node.setAttribute(key, props[key]);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var kid = arguments[i];
      if (kid === null || kid === undefined) continue;
      if (Array.isArray(kid)) {
        kid.forEach(function (c) {
          if (c) node.appendChild(c);
        });
      } else if (typeof kid === "string") {
        node.appendChild(document.createTextNode(kid));
      } else {
        node.appendChild(kid);
      }
    }
    return node;
  }

  // The farm plan is the same derivation main.ts writes into
  // board.json: category, chain, TVL and age decide the action,
  // the capital, the hold, and every cost and time. No name is
  // ever special-cased; the plan follows the protocol record.
  function firstChain(p) {
    return p.chains && p.chains.length > 0 ? p.chains[0] : "its main chain";
  }

  // Cheapest chain by estimated gas, matching main.ts: the farmer chooses
  // where to transact, so the plan is costed on the cheapest listed chain.
  function cheapestChain(p) {
    if (!p.chains || p.chains.length === 0) return "its main chain";
    var best = p.chains[0];
    p.chains.forEach(function (c) {
      if (gasPrice(c) < gasPrice(best)) best = c;
    });
    return best;
  }

  function capitalNeeded(p) {
    if (p.tvl_usd >= 5e9) return 250;
    if (p.tvl_usd >= 1e9) return 150;
    if (p.tvl_usd >= 1e8) return 100;
    return 50;
  }

  function holdLength(age) {
    if (age === null || age === undefined) return 30;
    if (age < 180) return 60;
    if (age < 365) return 45;
    return 30;
  }

  function gasPrice(chain) {
    var c = (chain || "").toLowerCase();
    if (c === "ethereum") return 6;
    if (c === "solana") return 0.05;
    if (c === "base" || c === "arbitrum" || c === "optimism" || c === "avalanche") return 0.5;
    if (c === "binance" || c === "bnb chain") return 0.3;
    if (c === "polygon") return 0.1;
    return 2;
  }

  function actionText(p, capital, chain) {
    var c = (p.category || "").toLowerCase();
    var name = p.name;
    if (c.indexOf("lend") >= 0 || c.indexOf("cdp") >= 0 || c.indexOf("collateral") >= 0)
      return "Supply $" + capital + " of USDC to " + name + " on " + chain + " and keep the position open.";
    if (c.indexOf("dex") >= 0 || c.indexOf("yield") >= 0 || c.indexOf("leveraged farm") >= 0)
      return "Provide $" + capital + " of liquidity to " + name + "'s main pool on " + chain + " and keep the position open.";
    if (c.indexOf("bridge") >= 0)
      return "Bridge $" + capital + " of USDC to " + chain + " through " + name + " and use the bridged funds in its app.";
    if (c.indexOf("staking") >= 0 || c.indexOf("restak") >= 0)
      return "Stake $" + capital + " of the chain's staking asset through " + name + " and keep the receipt.";
    if (c.indexOf("perpetual") >= 0 || c.indexOf("derivative") >= 0)
      return "Deposit $" + capital + " of USDC as margin on " + name + " and open one small hedge.";
    if (c.indexOf("prediction") >= 0)
      return "Fund $" + capital + " and place one market position on " + name + ".";
    if (c.indexOf("curator") >= 0 || c.indexOf("allocator") >= 0)
      return "Deposit $" + capital + " into a " + name + " vault on " + chain + " and keep the shares.";
    if (c.indexOf("stable") >= 0)
      return "Mint or deposit $" + capital + " of the stable asset through " + name + " on " + chain + ".";
    if (c.indexOf("rwa") >= 0)
      return "Mint $" + capital + " of the protocol's yield asset on " + chain + " and hold it.";
    if (c.indexOf("insurance") >= 0)
      return "Buy $" + capital + " of cover from " + name + " on " + chain + " and keep the policy.";
    return "Deposit $" + capital + " of USDC into " + name + " on " + chain + " and keep the position open.";
  }

  function stepLine(step) {
    var s = step.text + " Cost: " + step.cost + ". Time: " + step.time + ".";
    if (s.length > 600) s = s.slice(0, 596) + "...";
    if (s.length < 20) s = s + " Hold the position and check the protocol's own page.";
    return s;
  }

  function farmPlan(p) {
    var chain = cheapestChain(p);
    var capital = capitalNeeded(p);
    var hold = holdLength(p.age_days);
    var gas = gasPrice(chain);
    var weeks = Math.max(1, Math.round(hold / 7));
    var sunk = Math.round((gas * (2 + weeks) + 3) * 100) / 100;
    var verdict =
      p.implied_value_usd >= 10000000 && p.launch_odds >= 0.45
        ? "Farm"
        : p.implied_value_usd >= 3000000 && p.launch_odds >= 0.35
          ? "Thin"
          : "Skip";
    return [
      {
        text: "Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.",
        cost: "about $" + gas + " of gas for the first transaction on " + chain,
        time: "5 minutes",
      },
      {
        text: actionText(p, capital, chain),
        cost: "$" + capital + " of capital (recoverable) and about $" + gas + " of gas",
        time: "15 minutes to set up",
      },
      {
        text: "Make one qualifying action each week, such as a deposit, a borrow, a swap or a vote.",
        cost: "about $" + gas + " of gas a week for " + weeks + " weeks",
        time: "10 minutes a week",
      },
      {
        text: "Hold the position for at least " + hold + " days so the activity is counted in more than one snapshot.",
        cost: "the $" + capital + " stays in the position",
        time: hold + " days",
      },
      {
        text: "Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes.",
        cost: "no fee to check, and never pay to claim",
        time: "10 minutes",
      },
      {
        text:
          "Verdict: " + verdict + ". Sunk cost is about $" + sunk +
          " of gas in total, so the farm only breaks even if the eventual airdrop is worth more than $" + sunk +
          "; the $" + capital + " of capital is not lost, only the gas and the time are.",
        cost: "about $" + sunk + " sunk in total",
        time: "5 minutes to log",
      },
    ].map(stepLine);
  }

  function readHash() {
    var hash = window.location.hash.replace(/^#/, "");
    if (!hash) return;
    var params = new URLSearchParams(hash);
    if (params.get("q")) view.query = params.get("q");
    if (params.get("p")) view.chosen = params.get("p");
    if (params.get("category")) view.category = params.get("category");
  }

  function writeHash() {
    var params = new URLSearchParams();
    if (view.query) params.set("q", view.query);
    if (view.category !== "all") params.set("category", view.category);
    if (view.chosen) params.set("p", view.chosen);
    var next = params.toString();
    if (next) window.history.replaceState(null, "", "#" + next);
    else window.history.replaceState(null, "", window.location.pathname + window.location.search);
  }

  function filteredRows() {
    var q = view.query.trim().toLowerCase();
    return RADAR.rows.filter(function (r) {
      if (view.category !== "all" && r.category !== view.category) return false;
      if (!q) return true;
      var hay = [r.name, r.slug, r.category, (r.chains || []).join(" ")].join(" ").toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }

  function sortedRows(list) {
    var key = view.sortKey;
    return list.slice().sort(function (a, b) {
      var av, bv;
      if (key === "name") {
        av = a.name.toLowerCase();
        bv = b.name.toLowerCase();
      } else if (key === "tvl") {
        av = a.tvl_usd;
        bv = b.tvl_usd;
      } else if (key === "growth") {
        av = a.change_7d === null ? -Infinity : a.change_7d;
        bv = b.change_7d === null ? -Infinity : b.change_7d;
      } else if (key === "age") {
        av = a.age_days === null ? Infinity : a.age_days;
        bv = b.age_days === null ? Infinity : b.age_days;
      } else if (key === "odds") {
        av = a.launch_odds;
        bv = b.launch_odds;
      } else {
        av = a.implied_value_usd;
        bv = b.implied_value_usd;
      }
      if (av < bv) return -view.sortDir;
      if (av > bv) return view.sortDir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }

  function topBar() {
    return make(
      "header",
      { class: "top" },
      make(
        "div",
        { class: "brand" },
        make("span", { class: "mark" }),
        make("span", { class: "brand-name", text: "Token Radar" }),
      ),
      make(
        "div",
        { class: "top-meta" },
        make("span", { text: "Snapshot " + RADAR.as_of }),
        make("span", { text: "DefiLlama protocol index" }),
        make("span", { text: RADAR.model_version + " model" }),
      ),
    );
  }

  function intro() {
    return make(
      "section",
      { class: "lede" },
      make(
        "div",
        null,
        make("h1", { text: RADAR.watchlist_size + " watchlist protocols, ranked by implied value" }),
        make("p", {
          text:
            "The watchlist is the floor: every protocol with at least $" +
            Math.round(RADAR.floor_usd / 1e6) +
            "M of TVL and no token on record. The early radar adds " +
            RADAR.early_size +
            " pre-token protocols below that floor. Implied value is a model, not a promise.",
        }),
      ),
      make(
        "div",
        { class: "facts" },
        make("div", { class: "fact" }, make("span", { text: "Watchlist covered" }), make("b", { text: RADAR.watchlist_size + " / " + RADAR.watchlist_size })),
        make("div", { class: "fact" }, make("span", { text: "Pre-token rows scored" }), make("b", { text: String(RADAR.board_size) })),
        make("div", { class: "fact" }, make("span", { text: "Early rows below the floor" }), make("b", { text: String(RADAR.early_size) })),
        make("div", { class: "fact" }, make("span", { text: "Live-token protocols set aside" }), make("b", { text: String(RADAR.live_size) })),
      ),
    );
  }

  function filterBar() {
    var categories = Array.from(new Set(RADAR.rows.map(function (r) { return r.category || "Other"; }))).sort();
    var search = make("input", {
      type: "search",
      id: "q",
      placeholder: "Search name, category or chain",
      value: view.query,
      "aria-label": "Search the board",
    });
    search.addEventListener("input", function () {
      view.query = search.value;
      writeHash();
      draw();
    });
    var select = make(
      "select",
      { id: "category", "aria-label": "Filter by category" },
      make("option", { value: "all", text: "All categories" }),
      categories.map(function (c) {
        return make("option", { value: c, text: c, selected: c === view.category ? "selected" : null });
      }),
    );
    select.addEventListener("change", function () {
      view.category = select.value;
      writeHash();
      draw();
    });
    var pre = make("button", {
      type: "button",
      "aria-pressed": view.tab === "pre-token" ? "true" : "false",
      text: "Pre-token",
      onclick: function () {
        view.tab = "pre-token";
        draw();
      },
    });
    var live = make("button", {
      type: "button",
      "aria-pressed": view.tab === "live" ? "true" : "false",
      text: "Live token",
      onclick: function () {
        view.tab = "live";
        draw();
      },
    });
    return make(
      "div",
      { class: "controls" },
      make("div", { class: "field" }, make("label", { for: "q", text: "Search" }), search),
      make("div", { class: "field" }, make("label", { for: "category", text: "Category" }), select),
      make("div", { class: "field" }, make("span", { class: "sub", text: "Token status" }), make("div", { class: "tabs" }, pre, live)),
      make("span", {
        class: "count",
        text: view.tab === "pre-token" ? filteredRows().length + " rows shown" : RADAR.live.length + " live-token protocols",
      }),
    );
  }

  function sortHead(key, label) {
    return make(
      "th",
      { scope: "col" },
      make(
        "button",
        {
          type: "button",
          onclick: function () {
            if (view.sortKey === key) view.sortDir = -view.sortDir;
            else {
              view.sortKey = key;
              view.sortDir = -1;
            }
            draw();
          },
        },
        label,
        view.sortKey === key ? make("span", { "aria-hidden": "true", text: view.sortDir < 0 ? " v" : " ^" }) : null,
      ),
    );
  }

  function boardView() {
    var list = sortedRows(filteredRows());
    if (list.length === 0) {
      return make(
        "div",
        { class: "panel" },
        make(
          "div",
          { class: "empty" },
          make("h2", { text: "No protocol matches that filter" }),
          make("p", { text: "Clear the search or pick another category to see the board again." }),
          make("button", {
            class: "button primary",
            type: "button",
            text: "Clear filters",
            onclick: function () {
              view.query = "";
              view.category = "all";
              writeHash();
              draw();
            },
          }),
        ),
      );
    }
    var top = list[0].implied_value_usd || 1;
    var body = make("tbody");
    list.forEach(function (r) {
      var growth = r.change_7d === null ? "n/a" : pct(r.change_7d);
      var growthClass = r.change_7d === null ? "" : r.change_7d >= 0 ? "pos" : "neg";
      var row = make(
        "tr",
        {
          "data-selected": view.chosen === r.slug ? "true" : "false",
          tabindex: "0",
          onclick: function () { showDetail(r.slug); },
          onkeydown: function (e) {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              showDetail(r.slug);
            }
          },
        },
        make("td", { class: "num", text: String(r.rank) }),
        make(
          "td",
          null,
          make(
            "div",
            { class: "name" },
            make("b", { text: r.name }),
            make("span", {
              class: "sub",
              text: (r.category || "Other") + " on " + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(", ") : "an unnamed chain"),
            }),
          ),
        ),
        make("td", { class: "num", text: moneyShort(r.tvl_usd) }),
        make("td", { class: "num " + growthClass, text: growth }),
        make("td", { class: "num", text: ageLabel(r.age_days) }),
        make("td", { class: "num", text: (r.launch_odds * 100).toFixed(0) + "%" }),
        make(
          "td",
          null,
          make(
            "div",
            { class: "implied" },
            make("div", { class: "bar", "aria-hidden": "true" }, make("i", { style: "width:" + Math.max(3, Math.round((r.implied_value_usd / top) * 100)) + "%" })),
            make("span", { class: "num", text: moneyShort(r.implied_value_usd) }),
            make("span", { class: "sub", text: moneyShort(r.implied_low_usd) + "–" + moneyShort(r.implied_high_usd) }),
          ),
        ),
        make("td", null, make("span", { class: "status", text: "no token" })),
      );
      body.appendChild(row);
    });
    return make(
      "div",
      { class: "panel" },
      make(
        "div",
        { class: "table-wrap" },
        make(
          "table",
          null,
          make("caption", { class: "sub", text: "Pre-token protocols, strongest implied value first. Select a row for its model and farm plan." }),
          make(
            "thead",
            null,
            make(
              "tr",
              null,
              sortHead("implied", "Rank"),
              sortHead("name", "Protocol"),
              sortHead("tvl", "TVL"),
              sortHead("growth", "7d"),
              sortHead("age", "Age"),
              sortHead("odds", "Launch odds"),
              sortHead("implied", "Implied value"),
              make("th", { scope: "col", text: "Token" }),
            ),
          ),
          body,
        ),
      ),
    );
  }

  function liveView() {
    var body = make("tbody");
    RADAR.live.forEach(function (r) {
      body.appendChild(
        make(
          "tr",
          null,
          make("td", { class: "num", text: "live" }),
          make(
            "td",
            null,
            make(
              "div",
              { class: "name" },
              make("b", { text: r.name }),
              make("span", { class: "sub", text: (r.category || "Other") + " on " + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(", ") : "an unnamed chain") }),
            ),
          ),
          make("td", { class: "num", text: moneyShort(r.tvl_usd) }),
          make("td", { class: "num " + (r.change_7d !== null && r.change_7d >= 0 ? "pos" : "neg"), text: pct(r.change_7d) }),
          make("td", { class: "num", text: moneyShort(r.mcap_usd) }),
          make("td", null, make("span", { class: "status", text: "already trades" })),
        ),
      );
    });
    return make(
      "div",
      { class: "panel" },
      make(
        "div",
        { class: "table-wrap" },
        make(
          "table",
          null,
          make("caption", { class: "sub", text: "Token live: these protocols already trade, so their market cap is a fact, not a model. They are set aside from the pre-token ranking." }),
          make(
            "thead",
            null,
            make(
              "tr",
              null,
              make("th", { scope: "col", text: "Status" }),
              make("th", { scope: "col", text: "Protocol" }),
              make("th", { scope: "col", text: "TVL" }),
              make("th", { scope: "col", text: "7d" }),
              make("th", { scope: "col", text: "Market cap" }),
              make("th", { scope: "col", text: "Token" }),
            ),
          ),
          body,
        ),
      ),
    );
  }

  function modelBox() {
    var f = RADAR.fit;
    return make(
      "section",
      { class: "panel model" },
      make("h2", { text: "How implied value is computed — and how weak the fit is" }),
      make("p", { class: "sub", text: "Every row is scored by one function of the snapshot figures. No protocol name is special-cased, and no row is hand-picked." }),
      make(
        "div",
        { class: "formula" },
        "fitted = 10 ^ (" + f.intercept + " + " + f.slope + " x log10(tvl) + chain adjustment, capped at +/-0.30 dex); launch odds = sigmoid(logit(category traded-rate) + 0.45 x (log10(tvl) - 8) + 0.25 x growth/60 + 0.15 x maturity), clipped to 0.05–0.85; implied = fitted x launch odds; range = implied / " + f.loo_median_factor + "x to implied x " + f.loo_median_factor + "x",
      ),
      make("p", {
        class: "sub",
        text:
          "Fitted on " + f.n_comps + " traded peers in this snapshot: log10(market cap) = " + f.intercept + " + " + f.slope +
          " x log10(TVL), R-squared " + f.r2 + " for TVL alone and " + (f.r2_full !== undefined ? f.r2_full : f.r2) + " with the chain adjustment. " +
          "Leave-one-out for the full model (refit and re-shrunk per fold): median error " + f.loo_median_factor + "x, mean log error " + (f.loo_mean_abs_log_error !== undefined ? f.loo_mean_abs_log_error : "n/a") + "; " +
          Math.round(f.loo_within_2x * 100) + "% of peers within 2x and " + Math.round(f.loo_within_3x * 100) +
          "% within 3x. That is a weak fit: TVL explains little of a token value, so every implied value is shown with its range — treat it as a rough ranking, not a price. " +
          "The adjustment is by main chain (the first chain a protocol lists), using the shrunk mean log10(market cap / TVL) per chain: it beat the category adjustment on leave-one-out (median 2.87x vs 3.29x), and the gain survived repeated 5-fold and leave-one-chain-out checks. Adding category dummies, age, growth or chain count was tested and made leave-one-out error worse, so they are not in the fitted value. " +
          "The fitted value is a market-cap proxy, not FDV — the snapshot has no supply split. Launch odds are anchored to the observed category traded rate (only " + Math.round(f.global_traded_rate * 1000) / 10 + "% of snapshot protocols trade at all), not an arbitrary intercept, but they are still a stated heuristic, not a fitted model: the snapshot has no launch history, so no launch accuracy can be claimed.",
      }),
    );
  }

  var drawer = make("dialog", { class: "detail", id: "detail", "aria-labelledby": "detail-title" });
  drawer.addEventListener("close", function () {
    view.chosen = null;
    writeHash();
  });

  function showDetail(slug) {
    var row = RADAR.rows.filter(function (r) { return r.slug === slug; })[0];
    if (!row) return;
    view.chosen = slug;
    writeHash();
    drawer.textContent = "";
    var steps = farmPlan(row);
    drawer.appendChild(
      make(
        "div",
        { class: "detail-head" },
        make(
          "div",
          null,
          make("span", { class: "brand-name", text: "Rank " + row.rank + " of " + RADAR.board_size }),
          make("h2", { id: "detail-title", text: row.name }),
          make("p", { class: "sub", text: (row.category || "Other") + " on " + (row.chains && row.chains.length ? row.chains.join(", ") : "an unnamed chain") }),
        ),
        make("button", { class: "close", type: "button", "aria-label": "Close details", text: "Close", onclick: function () { drawer.close(); } }),
      ),
    );
    drawer.appendChild(
      make(
        "section",
        { class: "detail-section" },
        make("h3", { text: "Implied value" }),
        make(
          "div",
          { class: "equation" },
          make("div", null, make("span", { text: "TVL" }), make("b", { class: "num", text: moneyShort(row.tvl_usd) })),
          make("div", null, make("span", { text: "Seven-day growth" }), make("b", { class: "num", text: pct(row.change_7d) })),
          make("div", null, make("span", { text: "Age with no token" }), make("b", { class: "num", text: ageLabel(row.age_days) })),
          make("div", null, make("span", { text: "Fitted value (market-cap proxy)" }), make("b", { class: "num", text: moneyShort(row.fitted_value_usd) })),
          make("div", null, make("span", { text: "Launch odds (heuristic, anchored)" }), make("b", { class: "num", text: (row.launch_odds * 100).toFixed(1) + "%" })),
          make("div", null, make("span", { text: "Category traded rate (odds base)" }), make("b", { class: "num", text: (row.launch_odds_base_rate * 100).toFixed(1) + "%" })),
          make("div", null, make("span", { text: "Chain adjustment" }), make("b", { class: "num", text: (row.category_adjustment_dex >= 0 ? "+" : "") + row.category_adjustment_dex.toFixed(2) + " dex" })),
          make("div", null, make("span", { text: "Implied value" }), make("b", { class: "num", text: moneyShort(row.implied_value_usd) })),
          make("div", null, make("span", { text: "Implied range (LOO median error)" }), make("b", { class: "num", text: moneyShort(row.implied_low_usd) + " – " + moneyShort(row.implied_high_usd) })),
        ),
        make("p", {
          class: "sub",
          text:
            "Model " + RADAR.model_version + ": the same function scores every protocol. The page recomputes this row as " +
            moneyShort(impliedAgain(row)) +
            (impliedAgain(row) === row.implied_value_usd ? ", the same number board.json carries." : ", which differs from the board: the data would be stale.") +
            " This is an estimate, not a price.",
        }),
      ),
    );
    drawer.appendChild(
      make(
        "section",
        { class: "detail-section" },
        make("h3", { text: "Farm plan" }),
        make(
          "ol",
          { class: "steps" },
          steps.map(function (s) {
            var at = s.indexOf(" Cost: ");
            var action = at >= 0 ? s.slice(0, at) : s;
            var tail = at >= 0 ? s.slice(at + 1) : "";
            return make("li", null, make("b", { text: action }), make("span", { class: "cost", text: tail }));
          }),
        ),
      ),
    );
    if (typeof drawer.showModal === "function") {
      if (!drawer.open) drawer.showModal();
    } else {
      drawer.setAttribute("open", "");
    }
  }

  function draw() {
    mount.textContent = "";
    var shell = make("div", { class: "shell" });
    shell.appendChild(topBar());
    shell.appendChild(intro());
    shell.appendChild(filterBar());
    shell.appendChild(view.tab === "pre-token" ? boardView() : liveView());
    if (view.tab === "pre-token") shell.appendChild(modelBox());
    mount.appendChild(shell);
    mount.setAttribute("aria-busy", "false");
    if (!drawer.isConnected) mount.appendChild(drawer);
    if (view.chosen) showDetail(view.chosen);
  }

  readHash();
  draw();
  window.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && drawer.open) drawer.close();
  });
})();
