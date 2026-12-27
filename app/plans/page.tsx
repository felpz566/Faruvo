import Link from "next/link";
import { ArrowLeft, Check } from "lucide-react";
import "./plans.css";

const plans = [
  {
    id: "free",
    name: "Free",
    price: "R$ 0",
    period: "gratuito",
    description: "Para conhecer o Faruvo e usar o chat no dia a dia.",
    features: [
      "50 mensagens por dia",
      "APINex e OpenRouter · modelos gratuitos",
      "Studio e MCP: não incluídos",
      "Até 3 arquivos por mensagem · 3 MB no total",
      "Fila padrão · sem prioridade",
    ],
    cta: "Começar grátis",
  },
  {
    id: "go",
    name: "Go",
    price: "R$ 29,90",
    period: "/ mês",
    description: "Para conversar e criar com mais frequência.",
    features: [
      "300 mensagens por dia",
      "APINex e OpenRouter · modelos gratuitos",
      "Studio: acesso básico · MCP não incluído",
      "Até 8 arquivos por mensagem · 15 MB no total",
      "Fila padrão",
    ],
    cta: "Conhecer o Go",
  },
  {
    id: "plus",
    name: "Plus",
    price: "R$ 59,90",
    period: "/ mês",
    description: "Para desenvolvimento, projetos e fluxos de trabalho.",
    featured: true,
    features: [
      "1.000 mensagens por dia",
      "APINex e OpenRouter · modelos gratuitos",
      "Studio + conexão MCP",
      "Até 16 arquivos por mensagem · 30 MB no total",
      "Prioridade de processamento nível 1",
    ],
    cta: "Escolher o Plus",
  },
  {
    id: "ultra",
    name: "Ultra",
    price: "R$ 119,90",
    period: "/ mês",
    description: "Para uso intenso e projetos que exigem mais capacidade.",
    features: [
      "3.000 mensagens por dia",
      "APINex e OpenRouter · modelos gratuitos",
      "Studio + conexão MCP",
      "Até 24 arquivos por mensagem · 50 MB no total",
      "Prioridade máxima de processamento",
    ],
    cta: "Explorar o Ultra",
  },
];

export default function PlansPage() {
  return (
    <main className="plans-page">
      <header className="plans-topbar">
        <Link href="/" className="plans-back"><ArrowLeft size={16} /><span>Voltar</span></Link>
        <span className="plans-breadcrumb">Faruvo <span>/</span> Planos</span>
      </header>
      <section className="plans-content">
        <div className="plans-heading">
          <span className="plans-eyebrow">PLANOS E PREÇOS</span>
          <h1>Encontre o plano certo para você.</h1>
          <p>Limites e recursos transparentes para cada etapa dos seus projetos.</p>
        </div>
        <div className="plans-grid">
          {plans.map((plan) => (
            <article className={"plan-card" + (plan.featured ? " plan-card-featured" : "")} key={plan.id}>
              <div className="plan-card-top">
                <div className="plan-name-row">
                  <h2>{plan.name}</h2>
                  {plan.featured && <span className="plan-note">Mais escolhido</span>}
                </div>
                <p className="plan-description">{plan.description}</p>
              </div>
              <div className="plan-price-row">
                <span className="plan-price">{plan.price}</span>
                <span className="plan-period">{plan.period}</span>
              </div>
              <div className="plan-divider" />
              <p className="plan-includes">Limites e recursos propostos</p>
              <ul className="plan-features">
                {plan.features.map((feature) => <li key={feature}><Check size={15} aria-hidden="true" /><span>{feature}</span></li>)}
              </ul>
              <Link className={"plan-cta" + (plan.featured ? " primary" : "")} href="/#chat">{plan.cta}</Link>
            </article>
          ))}
        </div>
        <p className="plans-footnote">
          Importante: preços, cotas diárias, limites de arquivos e benefícios são uma estrutura proposta.
          Eles ainda não são aplicados nem cobrados. A contratação e o controle efetivo dos limites só serão
          ativados quando o sistema de pagamentos e assinaturas estiver integrado.
        </p>
      </section>
    </main>
  );
}
