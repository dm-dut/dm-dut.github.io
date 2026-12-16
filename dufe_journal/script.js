let currentTab = "cn";
let page = 1;
let pageSize = 50;
let years = {dufe_cn:2025,dufe_en:2025};

let allData = {
    cn: [],
    en: []
};

const rankOrder = ["T1", "T2", "A", "B", "C", "D", "其他"];

const tableConfig = {
    cn: {
        label: "中文期刊目录",
        file: "data/journals_cn.json",
        columns: [
            { key: "serial", label: "总序号", cls: "col-serial" },
            { key: "rank", label: "级别", cls: "col-rank", rank: true },
            { key: "title", label: "期刊名称", cls: "col-title" },
            { key: "publisher", label: "主办单位", cls: "col-publisher" }
        ],
        searchKeys: ["title", "publisher", "rank", "issn", "eissn"]
    },

    en: {
        label: "外文期刊目录",
        file: "data/journals_en.json",
        columns: [
            { key: "serial", label: "总序号", cls: "col-serial" },
            { key: "rank", label: "级别", cls: "col-rank", rank: true },
            { key: "title", label: "期刊名称", cls: "col-title" },
            { key: "issn", label: "ISSN", cls: "col-issn" },
            { key: "eissn", label: "eISSN", cls: "col-eissn" },
            { key: "IF", label: "影响因子", cls: "col-if", ifValue: true }
        ],
        searchKeys: ["title", "issn", "eissn", "rank", "IF"]
    }
};

function norm(v) {
    return String(v ?? "")
        .trim()
        .replace(/\u3000/g, " ")
        .replace(/\s+/g, " ")
        .toLowerCase();
}

function escapeHTML(v) {
    return String(v ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

function getCellValue(row, col) {
    let value = row[col.key];

    // 兼容不同 JSON 字段名
    if ((value === undefined || value === null || value === "") && col.key === "IF") {
        value = row["if"] ?? row["影响因子"] ?? row["impact_factor"] ?? "";
    }

    return value;
}

function matchKeyword(item, query, keys) {
    const q = norm(query);

    if (!q) {
        return true;
    }

    const haystack = norm(
        keys.map(k => {
            if (k === "IF") {
                return item["IF"] ?? item["if"] ?? item["影响因子"] ?? item["impact_factor"] ?? "";
            }
            return item[k] ?? "";
        }).join(" ")
    );

    const keywords = q.split(/\s+/).filter(Boolean);
    const compact = q.replace(/[-\s]/g, "");
    if (/^\d{7}[0-9x]$/.test(compact)) return [item.issn,item.eissn].some(x=>norm(x).replace(/[-\s]/g,"")===compact);

    return keywords.every(kw => haystack.includes(kw));
}

function rankSort(a, b) {
    const ra = rankOrder.indexOf(a.rank);
    const rb = rankOrder.indexOf(b.rank);

    const rankA = ra === -1 ? 99 : ra;
    const rankB = rb === -1 ? 99 : rb;

    const sa = Number.isFinite(Number(a.serial)) ? Number(a.serial) : 999999;
    const sb = Number.isFinite(Number(b.serial)) ? Number(b.serial) : 999999;

    return rankA - rankB || sa - sb || String(a.title).localeCompare(String(b.title));
}

async function readData(path) {
    const response = await fetch(path);
    if (!response.ok) throw new Error("目录读取失败");
    return response.json();
}

async function loadData() {
    try {
        const [cn, en, catalogueYears] = await Promise.all([
            readData(tableConfig.cn.file), readData(tableConfig.en.file),
            readData("data/catalog_years.json").catch(()=>({}))
        ]);
        allData.cn = cn.sort(rankSort);
        allData.en = en.sort(rankSort);
        years = {...years, ...catalogueYears};
        bindEvents();
        setTab(new URLSearchParams(location.search).get("lang")==="en" ? "en" : "cn");
    } catch {
        document.getElementById("resultInfo").textContent="暂时无法读取目录。";
    }
}

function bindEvents() {
    document.querySelectorAll(".tab").forEach(btn => {
        btn.addEventListener("click", () => setTab(btn.dataset.tab));
    });
    const filter = () => {page=1;applyFilters();};
    document.getElementById("keywordInput").addEventListener("input", filter);
    document.getElementById("rankFilter").addEventListener("change", filter);
    document.getElementById("sortDufe").addEventListener("change", filter);
    const form = document.getElementById("dufe-controls");
    form.addEventListener("submit",event=>{event.preventDefault();filter();});
    form.addEventListener("reset",()=>setTimeout(filter,0));
    document.getElementById("dufePageSize").addEventListener("change",event=>{
        pageSize = Number(event.target.value);
        filter();
    });
    for (const [id, destination] of [
        ["firstPage",()=>1], ["prevPage",()=>page-1], ["nextPage",()=>page+1],
        ["lastPage",()=>Number(document.getElementById("lastPage").dataset.page)]
    ]) {
        document.getElementById(id).addEventListener("click",()=>{
            page = destination();
            applyFilters();
            document.getElementById("tableScroll").scrollIntoView({block:"start"});
        });
    }
}

function setTab(tab) {
    currentTab = tab;
    page = 1;
    document.getElementById("journalTable").dataset.language = tab;
    document.getElementById("edition").textContent = years["dufe_"+tab]+" 年目录";
    document.querySelectorAll(".tab").forEach(btn => {
        const selected = btn.dataset.tab === tab;
        btn.setAttribute("aria-pressed", String(selected));
        btn.classList.toggle("active", selected);
    });
    const sorts = document.getElementById("sortDufe");
    sorts.querySelector('[value="if"]').disabled = tab==="cn";
    if(sorts.value==="if"&&tab==="cn")sorts.value="rank";
    populateRankFilter();
    applyFilters();
}

function populateRankFilter() {
    const select = document.getElementById("rankFilter");

    select.innerHTML = `<option value="">全部级别</option>`;

    const ranks = [...new Set(allData[currentTab].map(i => i.rank).filter(Boolean))]
        .sort((a, b) => {
            const ia = rankOrder.indexOf(a);
            const ib = rankOrder.indexOf(b);

            return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
        });

    ranks.forEach(r => {
        const opt = document.createElement("option");
        opt.value = r;
        opt.textContent = r;
        select.appendChild(opt);
    });
}

function applyFilters() {
    const query = document.getElementById("keywordInput").value;
    const rank = document.getElementById("rankFilter").value;

    const cfg = tableConfig[currentTab];

    const result = allData[currentTab].filter(item => {
        const mKeyword = matchKeyword(item, query, cfg.searchKeys);
        const mRank = !rank || item.rank === rank;

        return mKeyword && mRank;
    });

    const order = document.getElementById("sortDufe").value;
    if (order==="title") result.sort((a,b)=>String(a.title).localeCompare(String(b.title),"zh-CN"));
    if (order==="if") result.sort((a,b)=>(Number(b.IF)||0)-(Number(a.IF)||0)||rankSort(a,b));
    renderCurrentTable(result);
}

function renderCurrentTable(data) {
    const cfg = tableConfig[currentTab];

    const thead = document.getElementById("tableHead");
    const tbody = document.getElementById("tableBody");

    thead.innerHTML = `
        <tr>
            ${cfg.columns.map(col => `
                <th scope="col" class="${col.cls || ""}">
                    ${escapeHTML(col.label)}
                </th>
            `).join("")}
        </tr>
    `;

    const total = Math.max(1,Math.ceil(data.length/pageSize));
    page = Math.min(Math.max(1,page),total);
    document.getElementById("resultInfo").textContent = `匹配 ${data.length} 条，共 ${allData[currentTab].length} 条`;
    document.getElementById("pageInfo").textContent = `第 ${page} / ${total} 页`;
    document.getElementById("firstPage").disabled = document.getElementById("prevPage").disabled = page===1;
    const lastPage = document.getElementById("lastPage");
    lastPage.dataset.page = total;
    lastPage.disabled = document.getElementById("nextPage").disabled = page===total;

    if (!data.length) {
        tbody.innerHTML = `
            <tr>
                <td class="empty" colspan="${cfg.columns.length}">
                    无匹配记录
                </td>
            </tr>
        `;
        return;
    }

    tbody.innerHTML = data.slice((page-1)*pageSize,page*pageSize).map(row => {
        return `
            <tr>
                ${cfg.columns.map(col => {
                    const value = getCellValue(row, col);
                    let content;

                    if (col.rank) {
                        content = `<span class="rank">${escapeHTML(value || "-")}</span>`;
                    } else if (col.ifValue) {
                        content = value === "" || value === null || value === undefined
                            ? "-"
                            : `<span class="if-badge">${escapeHTML(value)}</span>`;
                    } else {
                        content = escapeHTML(value || "-");
                    }

                    return `
                        <td class="${col.cls || ""}" title="${escapeHTML(value)}">
                            ${content}
                        </td>
                    `;
                }).join("")}
            </tr>
        `;
    }).join("");
}

window.addEventListener("load", loadData);
