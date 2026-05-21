#!/usr/bin/env python3
"""生成面向非专业投资人的 API 中转站商业计划书 PDF（通俗表述）。"""

from pathlib import Path

from fpdf import FPDF

OUTPUT = Path(__file__).resolve().parents[1] / "API中转站-投资人版商业计划书.pdf"
FONT_PATH = Path("/Library/Fonts/Arial Unicode.ttf")

# 页面配色（投资人友好、偏商务蓝）
COLOR_PRIMARY = (25, 72, 130)
COLOR_ACCENT = (230, 240, 250)
COLOR_TEXT = (40, 40, 40)
COLOR_MUTED = (100, 100, 100)


class InvestorBP(FPDF):
    def __init__(self) -> None:
        super().__init__()
        self.add_font("uni", "", str(FONT_PATH))
        self.set_auto_page_break(auto=True, margin=20)

    def footer(self) -> None:
        self.set_y(-15)
        self.set_font("uni", size=9)
        self.set_text_color(*COLOR_MUTED)
        self.cell(0, 10, f"智汇 API · 商业计划书（投资人版）  第 {self.page_no()} 页", align="C")

    def cover(self) -> None:
        self.add_page()
        self.set_fill_color(*COLOR_PRIMARY)
        self.rect(0, 0, 210, 90, style="F")
        self.set_y(28)
        self.set_font("uni", size=26)
        self.set_text_color(255, 255, 255)
        self.cell(0, 14, "智汇 API", align="C", new_x="LMARGIN", new_y="NEXT")
        self.set_font("uni", size=14)
        self.cell(0, 10, "人工智能接口聚合服务平台", align="C", new_x="LMARGIN", new_y="NEXT")
        self.set_font("uni", size=12)
        self.cell(0, 10, "商业计划书（投资人版）", align="C", new_x="LMARGIN", new_y="NEXT")

        self.set_y(105)
        self.set_text_color(*COLOR_TEXT)
        self.set_font("uni", size=11)
        lines = [
            "阅读对象：非技术背景投资人",
            "文档目的：说明做什么生意、为何现在有机会、如何赚钱、需要多少资金",
            "规划周期：启动后 12 个月",
            "编制日期：2026 年 5 月",
            "保密声明：本文档仅供投资沟通使用",
        ]
        for line in lines:
            self.cell(0, 9, line, align="C", new_x="LMARGIN", new_y="NEXT")

    def section_title(self, num: str, title: str) -> None:
        if self.get_y() > 250:
            self.add_page()
        self.ln(4)
        self.set_fill_color(*COLOR_PRIMARY)
        self.set_text_color(255, 255, 255)
        self.set_font("uni", size=13)
        self.cell(0, 10, f"  {num}  {title}", new_x="LMARGIN", new_y="NEXT", fill=True)
        self.ln(3)
        self.set_text_color(*COLOR_TEXT)

    def sub_title(self, title: str) -> None:
        self.set_font("uni", size=12)
        self.set_text_color(*COLOR_PRIMARY)
        self.cell(0, 8, title, new_x="LMARGIN", new_y="NEXT")
        self.set_text_color(*COLOR_TEXT)
        self.ln(1)

    def body(self, text: str) -> None:
        self.set_font("uni", size=11)
        self.multi_cell(0, 7, text)
        self.ln(2)

    def bullet(self, text: str) -> None:
        self.set_font("uni", size=11)
        x = self.get_x()
        self.cell(6, 7, "•")
        self.multi_cell(0, 7, text)
        self.set_x(x)
        self.ln(1)

    def highlight_box(self, title: str, lines: list[str]) -> None:
        x, w, pad = 10, 190, 4
        y0 = self.get_y()
        est_h = 10 + len(lines) * 8 + 8
        self.set_fill_color(*COLOR_ACCENT)
        self.set_draw_color(*COLOR_PRIMARY)
        self.rect(x, y0, w, est_h, style="FD")
        self.set_xy(x + pad, y0 + 3)
        self.set_font("uni", size=12)
        self.set_text_color(*COLOR_PRIMARY)
        self.cell(w - pad * 2, 8, title, new_x="LMARGIN", new_y="NEXT")
        self.set_text_color(*COLOR_TEXT)
        self.set_font("uni", size=11)
        for line in lines:
            self.set_x(x + pad)
            self.multi_cell(w - pad * 2, 7, line)
        self.set_y(y0 + est_h + 2)

    def simple_table(self, headers: list[str], rows: list[list[str]], col_widths: list[int]) -> None:
        self.set_font("uni", size=10)
        self.set_fill_color(*COLOR_PRIMARY)
        self.set_text_color(255, 255, 255)
        for i, h in enumerate(headers):
            self.cell(col_widths[i], 8, h, border=1, fill=True, align="C")
        self.ln()
        self.set_text_color(*COLOR_TEXT)
        fill = False
        for row in rows:
            if fill:
                self.set_fill_color(245, 245, 245)
            else:
                self.set_fill_color(255, 255, 255)
            for i, val in enumerate(row):
                self.cell(col_widths[i], 8, val, border=1, fill=True)
            self.ln()
            fill = not fill
        self.ln(3)


def build() -> None:
    pdf = InvestorBP()
    pdf.cover()
    pdf.add_page()

    # —— 一页读懂 ——
    pdf.section_title("导读", "一页读懂本计划")
    pdf.highlight_box(
        "用一句话说明",
        [
            "我们做的是「人工智能能力批发转零售」：",
            "从 OpenAI、国内大模型厂商等处批量获取调用权限，",
            "再以简单、稳定、人民币付费的方式卖给开发者和创业团队。",
        ],
    )
    pdf.highlight_box(
        "投资人最关心的四个数字（12 个月目标，保守估计）",
        [
            "融资需求：80～150 万元（种子轮）",
            "目标付费客户：约 300 家",
            "月交易流水（GMV）：30～80 万元",
            "毛利率：约 15%～25%（合规采购前提下）",
        ],
    )

    pdf.section_title("一", "这是什么生意？（通俗版）")
    pdf.body(
        "ChatGPT 等大模型能力，需要通过「接口」才能被 App、网站、企业内部工具调用。"
        "官方接口类似「向电厂买电」：要海外账号、外币支付、多家厂商分别签约，对中小团队很麻烦。"
    )
    pdf.body(
        "我们的角色类似「售电公司」或「通信转售商」："
        "用户只需在我们平台注册、人民币充值、拿到一把「万能钥匙」，"
        "即可调用多家大模型，按实际使用量扣费。我们赚取批发价与零售价之间的差价，以及会员与技术服务费。"
    )
    pdf.sub_title("类比帮助理解")
    pdf.bullet("上游：大模型厂商（发电方）")
    pdf.bullet("我们：聚合平台（输配电 + 计费 + 客服）")
    pdf.bullet("下游：做 AI 应用的开发者、创业团队、外包公司（用电方）")

    pdf.section_title("二", "为什么现在有机会？")
    pdf.bullet("企业与大模型结合已从「尝鲜」进入「常态化使用」，调用量快速增长。")
    pdf.bullet("大量中小团队无力自行解决海外支付、多厂商对接与稳定性问题。")
    pdf.bullet("市场仍分散：个人小站点多、体验参差；正规、可开票、可信赖的品牌仍稀缺。")
    pdf.bullet("谁先建立「稳定 + 透明计费 + 客服」，越容易形成口碑与续费。")

    pdf.section_title("三", "客户是谁？他们为什么付钱？")
    pdf.simple_table(
        ["客户类型", "典型场景", "付费动机"],
        [
            ["独立开发者", "做小程序、插件、个人工具", "省事、按量付费、门槛低"],
            ["AI 创业团队", "产品需要对话、写作、分析能力", "快速验证、不想折腾多家合同"],
            ["外包/工作室", "给甲方做 Demo 或交付", "统一账单、多项目共用余额"],
            ["传统企业创新部门", "内部试点", "需要发票与可解释的供应商"],
        ],
        [45, 70, 75],
    )

    pdf.section_title("四", "怎么赚钱？")
    pdf.sub_title("主要收入")
    pdf.bullet("按量加价：用户每消耗 1 元上游成本，我们收取约 1.15～1.20 元（视模型而定）。")
    pdf.bullet("预充值：用户先存钱后使用，改善现金流，减少欠费风险。")
    pdf.bullet("会员/套餐：月费包一定额度，适合用量稳定的客户。")
    pdf.bullet("企业服务：专属通道、技术支持、发票与合同，收取服务费。")

    pdf.sub_title("成本主要有哪些")
    pdf.bullet("向上游采购或渠道拿货的成本（最大头）")
    pdf.bullet("服务器、带宽、监控与支付手续费")
    pdf.bullet("人员：研发、运营客服、商务")
    pdf.bullet("获客：内容、社群、少量投放")

    pdf.sub_title("赚钱逻辑（给投资人的公式）")
    pdf.body(
        "收入 ≈ 付费客户数 × 月均消费金额\n"
        "毛利 ≈ 收入 × 毛利率（目标 15%～25%）\n"
        "净利润 ≈ 毛利 − 人力与固定开支\n"
        "当付费客户规模上来、续费稳定后，边际成本下降，利润会明显改善。"
    )

    pdf.section_title("五", "产品长什么样？（不涉及技术细节）")
    pdf.body("用户能感知到的只有三件事：")
    pdf.bullet("一个网站/console：注册、充值、查看用了多少、花了多少钱")
    pdf.bullet("一把密钥：接入自己的软件，像插插座一样使用 AI 能力")
    pdf.bullet("客服与文档：出问题有人回应，不会「付了钱找不到人」")

    pdf.sub_title("分阶段交付")
    pdf.simple_table(
        ["阶段", "时间", "交付内容"],
        [
            ["第一阶段", "0～3 个月", "2～3 个主流模型、充值计费、基础客服"],
            ["第二阶段", "4～6 个月", "更多模型、团队账户、用量报表"],
            ["第三阶段", "7～12 个月", "企业合同、发票、专属服务"],
        ],
        [35, 40, 115],
    )

    pdf.section_title("六", "竞争格局与我们如何赢？")
    pdf.body("目前市场有四类玩家：")
    pdf.bullet("个人/小团队运营的低价站点：价格低，但稳定性与合规风险高。")
    pdf.bullet("云厂商模型广场：品牌强，但偏「生态绑定」，灵活度不如专注聚合商。")
    pdf.bullet("用户直连官方：最正规，但门槛高，不适合大量中小客户。")
    pdf.bullet("海外转售商：支付与售后对国内用户不友好。")

    pdf.sub_title("我们的差异化（可执行）")
    pdf.bullet("体验：5 分钟能跑通第一次调用，文档面向「非专家」也能看懂。")
    pdf.bullet("透明：价格表公开、余额与用量实时可查，减少「被暗扣」顾虑。")
    pdf.bullet("可靠：公开服务状态页，故障主动通知。")
    pdf.bullet("合规与信任：走正规供货、签署用户协议、逐步支持企业发票。")

    pdf.section_title("七", "未来 12 个月要达成什么？")
    pdf.simple_table(
        ["时间", "里程碑", "意义"],
        [
            ["第 1 月", "公司主体与协议就绪", "可合法收款与签约"],
            ["第 2～3 月", "产品公测、首批付费用户", "验证有人愿意付钱"],
            ["第 6 月", "约 100+ 付费客户", "模式跑通"],
            ["第 9 月", "签下首个企业客户", "证明可做大客单"],
            ["第 12 月", "约 300 付费客户", "具备下一轮估值基础"],
        ],
        [30, 75, 85],
    )

    pdf.section_title("八", "财务概览（保守情景）")
    pdf.body("以下为便于投资人快速判断的数量级，非审计后的精确预测。")
    pdf.simple_table(
        ["阶段", "月均付费客户", "月流水约", "月毛利约", "月固定成本约"],
        [
            ["前 3 个月", "50", "9 万", "1.6 万", "8 万"],
            ["4～6 个月", "120", "22 万", "4 万", "10 万"],
            ["7～12 个月", "220", "40 万", "7.2 万", "12 万"],
        ],
        [38, 38, 38, 38, 38],
    )
    pdf.body(
        "说明：前半年预计亏损，主要用于产品研发、上游押金与获客；"
        "盈亏平衡大致需要月流水达到 55～70 万区间（随团队规模浮动）。"
    )

    pdf.section_title("九", "本轮融资怎么用？")
    pdf.body("拟融资 80～150 万元（种子轮），出让股权比例可面谈，建议 10%～15%。")
    pdf.simple_table(
        ["用途", "占比", "说明"],
        [
            ["产品研发", "40%", "平台、计费、安全与监控"],
            ["上游与流动资金", "30%", "向厂商拿货、押金、周转"],
            ["市场与获客", "20%", "内容、社群、合作分佣"],
            ["合规与备用", "10%", "法务、工商、不可预见支出"],
        ],
        [50, 30, 110],
    )

    pdf.section_title("十", "团队需要什么样的人？")
    pdf.simple_table(
        ["角色", "人数", "作用"],
        [
            ["创始人", "1", "商务、融资、上游合作、整体方向"],
            ["技术负责人", "1", "保证平台稳定、按时交付"],
            ["运营/客服", "1", "留存用户、处理投诉、社群"],
            ["前端/产品（可兼职）", "0.5～1", "用户看得见的界面与文档"],
        ],
        [45, 25, 120],
    )
    pdf.body("启动期 3～5 人即可；不必一开始堆大规模团队。")

    pdf.section_title("十一", "主要风险与应对（诚实披露）")
    pdf.simple_table(
        ["风险", "对投资人的含义", "我们如何应对"],
        [
            ["上游涨价或断供", "利润变薄或服务中断", "多家货源、正规合同"],
            ["政策变化", "行业门槛提高", "尽早合规、数据最小化"],
            ["价格战", "毛利率下降", "做服务与信任，不长期打最低价"],
            ["团队与安全事件", "品牌受损", "密钥隔离、审计、应急预案"],
        ],
        [40, 55, 95],
    )

    pdf.section_title("十二", "投资人可能关心的问题（Q&A）")
    qa = [
        (
            "Q：这和炒概念有什么区别？",
            "A：我们赚的是真实发生的「调用量」差价，收入随客户用量增长，不是单靠讲故事。",
        ),
        (
            "Q：大厂会不会自己做，把我们挤掉？",
            "A：大厂服务大客户与自家生态；大量长尾中小客户需要更轻、更省事的聚合商，市场足够大。",
        ),
        (
            "Q：为什么用户不直接去官方？",
            "A：官方适合能搞定海外支付、多合同、自研运维的团队；我们服务的是「想快速用起来」的大多数。",
        ),
        (
            "Q：钱什么时候能回本？",
            "A：单客户获客成本目标控制在 80 元内，若月均贡献毛利约 36 元，约 2～3 个月可收回获客成本；"
            "公司整体盈亏取决于规模与团队成本，见第八节。",
        ),
        (
            "Q：退出路径？",
            "A：可能被云厂商、开发者平台收购；或成为持续分红的现金流业务。",
        ),
    ]
    for q, a in qa:
        pdf.sub_title(q)
        pdf.body(a)

    pdf.section_title("十三", "结论与下一步")
    pdf.body(
        "智汇 API 切入的是「人工智能普及过程中的基础设施层」——"
        "把复杂、分散的厂商能力，变成简单、可人民币付费的一站式服务。"
        "生意本质清晰：规模 × 差价 × 留存；关键在合规货源、稳定交付与信任。"
    )
    pdf.sub_title("若您有兴趣进一步了解，我们可以提供")
    pdf.bullet("10～20 页产品 Demo 或试用账号")
    pdf.bullet("上游合作意向或已签署的洽谈记录（脱敏）")
    pdf.bullet("内测用户反馈与留存数据（如有）")
    pdf.bullet("更详细的财务模型表（Excel）")

    pdf.ln(6)
    pdf.set_font("uni", size=11)
    pdf.set_text_color(*COLOR_PRIMARY)
    pdf.cell(0, 8, "联系方式：（请填入创始人姓名、电话、邮箱）", align="C")
    pdf.ln(8)
    pdf.set_text_color(*COLOR_MUTED)
    pdf.set_font("uni", size=10)
    pdf.multi_cell(
        0,
        6,
        "免责声明：本计划书所载预测、数字及里程碑均为管理层基于当前信息的估计，"
        "不构成对未来业绩的承诺。投资有风险，决策请结合自身判断。",
        align="C",
    )

    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    pdf.output(str(OUTPUT))
    print(OUTPUT)


if __name__ == "__main__":
    build()
