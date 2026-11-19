import Link from "next/link";
import { ArrowLeft, Check } from "lucide-react";
import "./plans.css";

const plans = [
  {
    id: "go",
    name: "Go",
    price: "R$ 29,90",
    description: "Para aproveitar o Faruvo no dia a dia.",
    features: [
      "Mais mensagens para conversar",
      "Acesso ao chat padrão do Faruvo",
      "Respostas personalizadas",
      "Mais espaço para desenvolver ideias",
      "Recursos essenciais da plataforma",
    ],
  },
  {
    id: "plus",
    name: "Plus",
    price: "R$ 59,90",
    description: "Para quem usa o Faruvo com frequência e cria projetos.",
    featured: true,
    features: [
      "Tudo do plano Go",
      "Um limite de mensagens maior",
      "Acesso ao Faruvo Code",
      "Mais espaço para tarefas longas",
      "Recursos avançados de criação",
    ],
  },
  {
    id: "ultra",
    name: "Ultra",
    price: "R$ 119,90",
    description: "Para quem precisa de mais capacidade no trabalho.",
    features: [
      "Tudo do plano Plus",
      "O maior limite de mensagens",
      "Prioridade de processamento",
      "Acesso antecipado a novidades",
      "Experiência completa do Faruvo Code",
    ],
  },
];

export default function PlansPage() {
  return (
    <main className="plans-page">
      <header className="plans-topbar">
        <Link href="/" className="plans-back">
          <ArrowLeft size={16} />
          <span>Voltar</span>
        </Link>
        <span className="plans-breadcrumb">Faruvo <span>/</span> Planos</span>
      </header>

      <section className="plans-content">
        <div className="plans-heading">
          <span className="plans-eyebrow">PLANOS E PREÇOS</span>
          <h1>Encontre o plano certo para você.</h1>
          <p>Mais espaço para pensar, conversar e tirar suas ideias do papel.</p>
        </div>

        <div className="plans-grid">
          {plans.map((plan) => (
            <article
              className={"plan-card" + (plan.featured ? " plan-card-featured" : "")}
              key={plan.id}
            >
              <div className="plan-card-top">
                <div className="plan-name-row">
                  <h2>{plan.name}</h2>
                  {plan.featured && <span className="plan-note">Mais recursos</span>}
                </div>
                <p className="plan-description">{plan.description}</p>
              </div>

              <div className="plan-price-row">
                <span className="plan-price">{plan.price}</span>
                <span className="plan-period">/ mês</span>
              </div>

              <div className="plan-divider" />

              <p className="plan-includes">O que está incluído</p>
              <ul className="plan-features">
                {plan.features.map((feature) => (
                  <li key={feature}>
                    <Check size={15} aria-hidden="true" />
                    <span>{feature}</span>
                  </li>
                ))}
              </ul>

              <Link
                className={"plan-cta" + (plan.featured ? " primary" : "")}
                href="/#chat"
              >
                Conhecer o Faruvo
              </Link>
            </article>
          ))}
        </div>

        <p className="plans-footnote">
          Os valores e benefícios exibidos representam a estrutura proposta dos planos.
          A contratação e os limites de uso serão ativados quando o sistema de assinaturas
          estiver conectado.
        </p>
      </section>
    </main>
  );
}
