#!/usr/bin/env python3
"""生成 API 中转站简易商业计划书 Word 文档。"""

from pathlib import Path

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.shared import Pt, Cm
from docx.oxml.ns import qn

OUTPUT = Path(__file__).resolve().parents[1] / "API中转站-简易商业计划书.docx"


def set_doc_defaults(doc: Document) -> None:
    section = doc.sections[0]
    section.top_margin = Cm(2.5)
    section.bottom_margin = Cm(2.5)
    section.left_margin = Cm(2.8)
    section.right_margin = Cm(2.8)
    style = doc.styles["Normal"]
    style.font.name = "宋体"
    style._element.rPr.rFonts.set(qn("w:eastAsia"), "宋体")
    style.font.size = Pt(11)


def add_title(doc: Document, text: str, level: int = 0) -> None:
    if level == 0:
        p = doc.add_paragraph()
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        run = p.add_run(text)
        run.bold = True
        run.font.size = Pt(22)
        run.font.name = "黑体"
        run._element.rPr.rFonts.set(qn("w:eastAsia"), "黑体")
    else:
        doc.add_heading(text, level=level)


def add_para(doc: Document, text: str, bold: bool = False) -> None:
    p = doc.add_paragraph()
    run = p.add_run(text)
    run.bold = bold


def add_table(doc: Document, headers: list[str], rows: list[list[str]]) -> None:
    table = doc.add_table(rows=1 + len(rows), cols=len(headers))
    table.style = "Table Grid"
    hdr_cells = table.rows[0].cells
    for i, h in enumerate(headers):
        hdr_cells[i].text = h
        for p in hdr_cells[i].paragraphs:
            for r in p.runs:
                r.bold = True
    for ri, row in enumerate(rows):
        for ci, val in enumerate(row):
            table.rows[ri + 1].cells[ci].text = val
    doc.add_paragraph()


def build() -> None:
    doc = Document()
    set_doc_defaults(doc)

    add_title(doc, "API 中转站 — 简易商业计划书", 0)
    add_para(doc, "版本：V0.1（概念验证级）")
    add_para(doc, "周期假设：启动后 12 个月")
    add_para(doc, "定位：面向国内开发者与小团队的多模型 API 聚合与按量计费平台")
    doc.add_paragraph()

    add_title(doc, "一、执行摘要", 1)
    add_para(doc, "项目名称：智汇 API（示例名，可替换）")
    add_para(
        doc,
        "一句话：为开发者和中小团队提供「一个 Key、多家模型、人民币充值、稳定可用」的 API 聚合服务。",
    )
    add_para(doc, "解决的问题：", bold=True)
    for item in [
        "多家模型账号申请、充值、对接成本高",
        "官方 API 访问与支付对部分用户不友好",
        "小团队缺乏网关、计费、监控能力",
    ]:
        doc.add_paragraph(item, style="List Bullet")

    add_para(
        doc,
        "商业模式：向上游采购或签约渠道 → 对用户按 token/次加价或套餐收费 → 赚取差价与服务费。",
    )
    add_para(doc, "12 个月目标（保守）：", bold=True)
    for item in [
        "注册用户 3,000+，付费用户 300+",
        "月流水（GMV）30–80 万元，毛利率 15%–25%（合规渠道前提下）",
        "完成基础网关、计费、文档与客服体系，签约至少 2 家上游或正规代理",
    ]:
        doc.add_paragraph(item, style="List Bullet")
    add_para(doc, "资金需求：种子轮 80–150 万元（技术 2 人 + 运营 1 人 + 上游预充值 + 合规与推广）")

    add_title(doc, "二、市场分析", 1)
    add_title(doc, "2.1 市场规模", 2)
    for item in [
        "大模型 API 调用量持续增长，独立开发者、AI 应用、外包团队是高频客群。",
        "「中转/聚合」需求主要来自：接入便利、多模型统一、人民币结算、访问稳定性。",
    ]:
        doc.add_paragraph(item, style="List Bullet")

    add_title(doc, "2.2 目标客户", 2)
    add_table(
        doc,
        ["优先级", "客群", "需求", "付费意愿"],
        [
            ["P0", "独立开发者、学生", "低价试用、文档清晰", "中"],
            ["P1", "10 人以内 AI 创业团队", "稳定、发票、简单 SLA", "高"],
            ["P2", "外包/工作室", "多项目共用余额、用量报表", "中高"],
            ["P3", "中小企业", "合同、私有化", "高但销售周期长"],
        ],
    )

    add_title(doc, "2.3 竞争与差异化", 2)
    add_para(doc, "竞品类型：个人站长型中转、海外 Reseller、云厂商模型广场、官方直连。")
    add_para(doc, "差异化方向（建议选 2–3 个做实）：", bold=True)
    for item in [
        "体验：OpenAI 兼容接口 + 5 分钟接入文档 + 在线调试台",
        "透明：实时用量、价目表、失败原因可查",
        "可靠：多 Key 轮询、余额告警、状态页",
        "合规：正规渠道、服务协议、可选发票（B 端）",
    ]:
        doc.add_paragraph(item, style="List Number")

    add_title(doc, "三、产品与服务", 1)
    add_title(doc, "3.1 核心产品（MVP，3 个月内）", 2)
    add_table(
        doc,
        ["模块", "功能"],
        [
            ["用户端", "注册、充值、API Key、用量仪表盘"],
            ["网关", "鉴权、限流、路由至多上游、日志"],
            ["计费", "按 token/请求扣费、余额不足拦截"],
            ["模型", "先接 2–3 个主流模型"],
            ["支持", "文档、FAQ、工单/社群客服"],
        ],
    )

    add_title(doc, "3.2 第二阶段（6–12 个月）", 2)
    for item in [
        "套餐/会员、团队子账号、项目级 Key",
        "企业合同、专属配额、简易 SLA",
        "Webhook、用量导出、成本分析看板",
    ]:
        doc.add_paragraph(item, style="List Bullet")

    add_title(doc, "3.3 不做或慎做", 2)
    for item in [
        "不明来源的「超低价」账号池（合规与封号风险）",
        "未经授权存储用户对话用于训练",
    ]:
        doc.add_paragraph(item, style="List Bullet")

    add_title(doc, "四、商业模式与定价", 1)
    add_title(doc, "4.1 收入来源", 2)
    for item in [
        "按量加价（主）：在官方或批发价上加 10%–20%",
        "预充值：用户先充后扣，改善现金流",
        "会员/套餐：月费含一定额度 + 更高 QPS",
        "企业服务：部署费、技术支持、发票服务费",
    ]:
        doc.add_paragraph(item, style="List Number")

    add_title(doc, "4.2 定价示例（示意）", 2)
    add_table(
        doc,
        ["模型", "上游成本（示意）", "零售价", "毛利空间"],
        [
            ["文本旗舰模型", "100 元 / 1M tokens", "115–120 元", "15%–20%"],
            ["文本经济模型", "20 元 / 1M tokens", "24–26 元", "20%–30%"],
            ["新用户", "—", "注册送 5–10 元体验金", "获客成本"],
        ],
    )

    add_title(doc, "4.3 单位经济（单客户粗算）", 2)
    add_para(doc, "假设月均消费 200 元，毛利率 18% → 月毛利 36 元/人。")
    add_para(doc, "获客成本（CAC）目标 < 80 元 → 约 2–3 个月回收（若留存 ≥ 6 个月则可行）。")

    add_title(doc, "五、运营与获客", 1)
    add_title(doc, "5.1 获客渠道", 2)
    add_table(
        doc,
        ["渠道", "动作", "预算占比（示意）"],
        [
            ["内容", "接入教程、对比测评、开源 Demo", "30%"],
            ["社区", "开发者群、知乎、B 站短视频", "25%"],
            ["合作", "教程作者分佣、低代码平台插件", "25%"],
            ["投放", "搜索/信息流小预算测试", "20%"],
        ],
    )

    add_title(doc, "5.2 留存", 2)
    for item in ["余额不足提醒", "用量周报、活动通知", "稳定优先于长期最低价"]:
        doc.add_paragraph(item, style="List Bullet")

    add_title(doc, "5.3 关键指标", 2)
    add_para(doc, "北极星：月活跃付费用户数 × 人均消耗")
    add_para(doc, "辅助：注册→首充转化率、7 日留存、API 成功率、毛利率、投诉率")

    add_title(doc, "六、团队与组织", 1)
    add_title(doc, "6.1 启动期最小团队（3–5 人）", 2)
    add_table(
        doc,
        ["角色", "职责"],
        [
            ["创始人/CEO", "商务、上游合作、融资、合规"],
            ["后端（1）", "网关、计费、上游对接"],
            ["全栈/前端（0.5–1）", "控制台、文档站"],
            ["运营/客服（1）", "社群、工单、内容"],
        ],
    )

    add_title(doc, "6.2 外包/顾问", 2)
    for item in ["法务（用户协议、隐私政策）", "财务（充值、税务、对账）"]:
        doc.add_paragraph(item, style="List Bullet")

    add_title(doc, "七、财务预测（简化，12 个月）", 1)
    add_para(
        doc,
        "假设：月均付费用户从 30 增至 250；人均月消费 180 元；综合毛利率 18%。",
    )
    add_table(
        doc,
        ["月份段", "付费用户（均）", "月 GMV（约）", "月毛利（约）", "月固定成本（约）"],
        [
            ["1–3", "50", "9 万", "1.6 万", "8 万"],
            ["4–6", "120", "22 万", "4 万", "10 万"],
            ["7–12", "220", "40 万", "7.2 万", "12 万"],
        ],
    )
    add_para(doc, "说明：前 6 个月大概率净亏损；盈亏平衡点粗算约月 GMV 55–70 万。")

    add_title(doc, "启动资金用途（150 万示例）", 2)
    add_table(
        doc,
        ["项目", "金额（万）"],
        [
            ["人力 12 个月", "90"],
            ["上游预充值/保证金", "30"],
            ["云资源、CDN、监控", "10"],
            ["推广与内容", "12"],
            ["法务、工商、备用金", "8"],
        ],
    )

    add_title(doc, "八、风险与对策", 1)
    add_table(
        doc,
        ["风险", "影响", "对策"],
        [
            ["上游封号/涨价", "服务中断、毛利消失", "多上游、正规合同"],
            ["政策与合规", "业务叫停", "咨询律师、必要备案"],
            ["价格战", "毛利被压薄", "体验与稳定性差异化"],
            ["客户流失", "收入波动", "预充值、企业合同"],
            ["安全事件", "品牌受损", "Key 隔离、审计日志"],
        ],
    )

    add_title(doc, "九、里程碑（12 个月路线图）", 1)
    add_table(
        doc,
        ["时间", "里程碑"],
        [
            ["M1", "公司主体、协议上线；内测网关"],
            ["M2", "MVP 公测：2 模型 + 充值 + 文档"],
            ["M3", "100 付费用户；状态页上线"],
            ["M6", "5 模型；团队版；毛利率稳定 15%+"],
            ["M9", "首单企业客户"],
            ["M12", "付费 300+；评估扩张或 A 轮"],
        ],
    )

    add_title(doc, "十、融资与退出（可选）", 1)
    for item in [
        "融资轮次：种子 80–150 万，出让 10%–15%",
        "资金用途：产品 40%、上游与现金流 30%、获客 20%、合规与备用 10%",
        "退出想象：被云/开发者平台收购，或作为现金流业务持续经营",
    ]:
        doc.add_paragraph(item, style="List Bullet")

    add_title(doc, "十一、结论", 1)
    add_para(
        doc,
        "API 中转站本质是「渠道 + 工程 + 信任」的生意：技术门槛中等，合规与上游关系决定天花板。"
        "适合有开发者社区资源、能搞定正规供货、愿意长期做客服与稳定的团队。",
    )
    add_para(doc, "建议下一步：", bold=True)
    for item in [
        "2 周技术 Demo + 10 人内测，验证延迟与稳定性",
        "并行谈 1 家上游/代理商，确认转售条款",
        "算清单客户毛利与 CAC，再决定是否全职投入",
    ]:
        doc.add_paragraph(item, style="List Number")

    doc.add_paragraph()
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    run = p.add_run("文档生成日期：2026 年 5 月")
    run.italic = True

    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    doc.save(OUTPUT)
    print(OUTPUT)


if __name__ == "__main__":
    build()
