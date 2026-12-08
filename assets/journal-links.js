"use strict";

const {source, directory} = document.body.dataset;
const isSubmission = directory === "submission";
const tabs = document.querySelector("#directory-categories");
const search = document.querySelector("#directory-search");
// An older published companion page may still have the removed selector.
document.querySelector("#directory-sort")?.closest("label")?.remove();
const content = document.querySelector("#content");
const submissionCategories = ["Editorial Manager", "ScholarOne Manuscripts", "出版商/综合投稿平台", "中文期刊投稿系统"];
const esc = value => String(value ?? "").replace(/[&<>"']/g, c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
const normalize = value => String(value ?? "").normalize("NFKC").trim().toLocaleLowerCase();
let records = [], categories = [], active = "";

function publicUrl(value) {
  try {
    const {protocol, href} = new URL(value);
    return ["https:","http:"].includes(protocol) ? href : "";
  } catch { return ""; }
}

function linked(label, href, classes) {
  const name = esc(label);
  return href
    ? `<a class="${classes}" href="${esc(href)}" target="_blank" rel="noopener noreferrer">${name}</a>`
    : `<span class="${classes}">${name}</span>`;
}

function colorClass(category) {
  const index = submissionCategories.indexOf(category);
  return index < 0 ? "" : `cat-${index}`;
}

function entry(row) {
  const main = linked(row.title, row.href, ["journal-link", isSubmission && colorClass(row.category)].filter(Boolean).join(" "));
  if (isSubmission) return main;
  const extras = row.extras.map(({label, href})=>linked(label, href, "extra-link")).join("");
  return `<li class="journal-card">${main}${extras ? `<div class="journal-extras">${extras}</div>` : ""}</li>`;
}

function section(rows, category) {
  if (!rows.length) return "";
  const items = rows.map(entry).join("");
  if (isSubmission) {
    const heading = `<div class="section-head"><h2>${esc(category)}</h2><span class="count">${rows.length} 个</span></div>`;
    return `<section class="${colorClass(category)}">${heading}<div class="list">${items}</div></section>`;
  }
  const heading = !active ? `<h2 class="category-heading"><span>${esc(category)}</span></h2>` : "";
  return `<section class="category-section" data-category="${esc(category)}">${heading}<ul class="journal-grid">${items}</ul></section>`;
}

function render() {
  for (const tab of tabs.querySelectorAll("button")) {
    const selected = tab.dataset.cat === active;
    tab.classList.toggle("active", selected);
    tab.setAttribute("aria-pressed", String(selected));
  }
  const terms = normalize(search.value).split(/\s+/).filter(Boolean);
  const shown = records.filter(row=>(!active || row.category===active) && terms.every(t=>row.search.includes(t)));
  content.innerHTML = (active ? [active] : categories)
    .map(category=>section(shown.filter(row=>row.category===category), category)).join("");
  if (!shown.length) content.innerHTML = '<div class="empty" style="display:block">没有匹配的记录。</div>';
}

async function load() {
  try {
    const response = await fetch(source);
    if (!response.ok) throw new Error("读取失败");
    const data = await response.json();
    const rows = isSubmission ? data.links : data.journals;
    records = (rows || []).map(row=>{
      const category = row.category || "其他";
      const title = isSubmission ? row.name_cn || row.name_en || row.name || "未命名" : row.journal || "未命名";
      const href = publicUrl(row.url);
      const extras = Array.isArray(row.extra_links) ? row.extra_links.flatMap(link=>{
        const url = publicUrl(link?.url);
        return url && url !== href ? [{label:link.label || "链接", href:url}] : [];
      }) : [];
      const text = normalize([title,category,row.name_en,row.abbr,row.platform,row.note,href,
        ...extras.map(link=>`${link.label} ${link.href}`)].join(" "));
      return {category,title,href,extras,search:text};
    });
    const present = new Set(records.map(row=>row.category));
    categories = [...new Set([...(data.categories || []), ...present])].filter(category=>present.has(category));
    tabs.innerHTML = ["", ...categories].map(category=>{
      const classes = ["tab", isSubmission && colorClass(category)].filter(Boolean).join(" ");
      return `<button type="button" class="${classes}" data-cat="${esc(category)}">${esc(category || "全部")}</button>`;
    }).join("");
    for (const button of tabs.querySelectorAll("button")) {
      button.addEventListener("click", ()=>{active = button.dataset.cat; render();});
    }
    search.addEventListener("input",render);
    render();
  } catch {
    content.innerHTML = '<div class="empty" style="display:block">无法载入目录。</div>';
  }
}

load();
