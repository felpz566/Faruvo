import Link from "next/link";
import { ArrowLeft, Check, Code2, Crown, MessageSquare, Sparkles, Zap } from "lucide-react";

const plans = [
  {
    id: "go",
    name: "Go",
    price: "R$ 29,90",
    description: "Para quem quer conversar mais e aproveitar o Faruvo no dia a dia.",
    icon: Zap,
    features: [
      "Mais mensagens para conversar sem acabar tão rápido",
      "Acesso ao chat padrão do Faruvo",
      "Respostas personalizadas com suas preferências",
      "Conversas com mais espaço para desenvolver ideias",
      "Acesso aos recursos essenciais da plataforma",
    ],
  },
  {
    id: "plus",
    name: "Plus",
    price: "R$ 59,90",
    description: "Para quem usa o Faruvo com frequência e também cria projetos.",
    icon: Sparkles,
    featured: true,
    features: [
      "Tudo do plano Go",
      "Muito mais mensagens",
      "Acesso ao Faruvo Code",
      "Mais espaço para tarefas longas e projetos",
      "Acesso a recursos avançados de criação",
    ],
  },
  {
    id: "ultra",
    name: "Ultra",
    price: "R$ 119,90",
    description: "A experiência mais completa do Faruvo, para uso intenso.",
    icon: Crown,
    features: [
      "Tudo do plano Plus",
      "Limite de mensagens ainda maior",
      "Maior prioridade de processamento",
      "Acesso antecipado a novos recursos",
      "Experiência completa do Faruvo Code",
    ],
  },
];

export default function PlansPage() {
  return (
    <main className="plans-page">
      <header className="plans-topbar">
        <Link href="/" className="plans-back"><ArrowLeft size={16} /> Voltar ao Faruvo</Link>
        <span>Faruvo / Planos</span>
      </header>
      <section className="plans-content">
        <div className="plans-heading">
          <span className="plans-eyebrow"><Sparkles size={14} /> ESCOLHA SUA EXPERIÊNCIA</span>
          <h1>Um plano para cada ideia.</h1>
          <p>Mais liberdade para conversar, criar e transformar projetos em realidade.</p>
        </div>
        <div className="plans-grid">
          {plans.map((plan) => {
            const Icon = plan.icon;
            return (
              <article className={"plan-card" + (plan.featured ? " plan-card-featured" : "")} key={plan.id}>
                {plan.featured && <span className="plan-popular">MAIS ESCOLHIDO</span>}
                <div className="plan-name"><span className="plan-icon"><Icon size={18} /></span><h2>{plan.name}</h2></div>
                <p className="plan-description">{plan.description}</p>
                <div className="plan-price">{plan.price}<span>/mês</span></div>
                <div className="plan-divider" />
                <ul className="plan-features">
                  {plan.features.map((feature) => <li key={feature}><Check size={15} /> <span>{feature}</span></li>)}
                </ul>
                <Link className={"plan-cta" + (plan.featured ? " primary" : "")} href="/#chat">
                  Conhecer o Faruvo <ArrowLeft size={14} />
                </Link>
              </article>
            );
          })}
        </div>
        <p className="plans-footnote">Os valores e benefícios exibidos representam a estrutura proposta dos planos. A contratação e os limites de uso serão ativados quando o sistema de assinaturas estiver conectado.</p>
      </section>
    </main>
  );
}
