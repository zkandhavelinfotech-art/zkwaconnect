import type { FlowGraph } from "@/lib/flows/types"

export type FlowPreset = { id:string; name:string; icon:string; description:string; flow:FlowGraph }

export const ZK_MASTER_FLOW: FlowGraph = {
  nodes: [
    {
      id: "start",
      type: "start",
      x: 40,
      y: 350,
      data: {
        triggerType: "KEYWORD",
        keywords: ["hi", "hello", "hey", "start", "menu", "products", "services", "demo", "pricing", "zk", "zkwa", "info"],
        match: "CONTAINS",
      },
    },
    {
      id: "menu",
      type: "list",
      x: 340,
      y: 300,
      data: {
        header: "Zkandhavel Infotech 👋",
        text: "Hi {{name}}! Welcome to *Zkandhavel Infotech Private Limited* — Official Meta Tech Provider & Enterprise SaaS Partner.\n\nExplore our SaaS products and IT engineering services below to scale your business with automation:",
        footer: "Reply with any number or select an option",
        buttonLabel: "View Products & Services",
        options: [
          { id: "zkcommerce", title: "🛍️ ZKCommerce", description: "WhatsApp Store, Catalog, Cart & Payments" },
          { id: "zkmetaads", title: "📢 ZKMetaAds", description: "Click-to-WhatsApp Ads & Smart Lead Routing" },
          { id: "zkgrowth360", title: "📈 ZKGrowth360", description: "Omnichannel Growth CRM & Auto Follow-ups" },
          { id: "zkwaconnect", title: "💬 ZKWAConnect", description: "Official Meta Cloud API & Broadcast Gateway" },
          { id: "custom_dev", title: "💻 Custom IT & Software", description: "Web, Mobile App & ERP Development" },
          { id: "human_agent", title: "🧑‍💼 Talk to Specialist", description: "Connect with our solutions consultant" },
        ],
      },
    },

    // --- TRACK 1: ZKCommerce ---
    {
      id: "zkc_info",
      type: "buttons",
      x: 740,
      y: 50,
      data: {
        header: "🛍️ ZKCommerce",
        text: "*ZKCommerce — WhatsApp Storefront & E-Commerce Automation*\n\nTurn your WhatsApp into a 24/7 automated store:\n• Sync Meta Commerce Product Catalog\n• Native In-Chat Cart & Multi-Product selection\n• Automated UPI, QR & Razorpay payment links\n• Instant order confirmation & real-time delivery tracking\n\nStarting at ₹1,499/mo. Choose your next step:",
        footer: "ZKCommerce by Zkandhavel Infotech",
        options: [
          { id: "zkc_demo", title: "Book Live Demo" },
          { id: "zkc_pricing", title: "View Plans" },
          { id: "back_menu", title: "Main Menu" },
        ],
      },
    },
    {
      id: "zkc_price_msg",
      type: "message",
      x: 1080,
      y: -20,
      data: {
        text: "*🛍️ ZKCommerce Plans & Pricing:*\n\n• *Starter*: ₹1,499/mo (Up to 250 Products, Cart, UPI Pay)\n• *Growth*: ₹2,999/mo (Unlimited Products, Order Status Bot, Razorpay/Stripe)\n• *Enterprise*: Custom multi-store catalog sync\n\nVisit: https://zkcommerce.zkwaconnect.in\nReply *DEMO* anytime to speak with a commerce specialist!",
      },
    },

    // --- TRACK 2: ZKMetaAds ---
    {
      id: "zkm_info",
      type: "buttons",
      x: 740,
      y: 220,
      data: {
        header: "📢 ZKMetaAds",
        text: "*ZKMetaAds — Click-to-WhatsApp (CTWA) Ad Mastery*\n\nSupercharge your Meta Ads ROI with direct lead routing:\n• Set up high-converting Click-to-WhatsApp ads\n• Automated referral attribution & tracking per ad creative\n• Instant personalized welcome journeys for ad visitors\n• 5x lower customer acquisition cost compared to landing pages\n\nWhat would you like to explore?",
        footer: "ZKMetaAds by Zkandhavel Infotech",
        options: [
          { id: "zkm_audit", title: "Free Ad Audit" },
          { id: "zkm_plans", title: "Ad Plans" },
          { id: "back_menu", title: "Main Menu" },
        ],
      },
    },
    {
      id: "zkm_plan_msg",
      type: "message",
      x: 1080,
      y: 160,
      data: {
        text: "*📢 ZKMetaAds Packages:*\n\n• *Campaign Launch*: Ad creative setup, CTWA integration & tracking.\n• *Managed Growth*: Weekly optimization, A/B testing & lead qualification flow.\n• *Free Offer*: We will audit your current Facebook/Instagram ad spend at zero cost!\n\nReply *AUDIT* or share your website to begin.",
      },
    },

    // --- TRACK 3: ZKGrowth360 ---
    {
      id: "zkg_info",
      type: "buttons",
      x: 740,
      y: 390,
      data: {
        header: "📈 ZKGrowth360",
        text: "*ZKGrowth360 — Omnichannel Growth CRM*\n\nAutomate your customer retention and sales pipeline:\n• Centralized customer database with custom attributes & tags\n• Drip marketing sequences & automated re-engagement\n• Shared team inbox with agent performance metrics\n• Real-time revenue analytics & lead scoring\n\nHow would you like to proceed?",
        footer: "ZKGrowth360 by Zkandhavel Infotech",
        options: [
          { id: "zkg_trial", title: "7-Day Free Trial" },
          { id: "zkg_demo", title: "Book CRM Demo" },
          { id: "back_menu", title: "Main Menu" },
        ],
      },
    },

    // --- TRACK 4: ZKWAConnect ---
    {
      id: "zkw_info",
      type: "buttons",
      x: 740,
      y: 560,
      data: {
        header: "💬 ZKWAConnect",
        text: "*ZKWAConnect — Official WhatsApp Business API Platform*\n\nYour complete WhatsApp marketing & customer engagement powerhouse:\n• Official Meta Cloud API integration (Zero ban risk)\n• Broadcast bulk marketing campaigns to 100,000+ contacts\n• Drag-and-drop Visual Chatbot FlowBuilder\n• Green Tick (OBA) verification assistance\n• Multi-agent live chat inbox\n\nPlans start at ₹999/mo (Free forever tier available).",
        footer: "ZKWAConnect by Zkandhavel Infotech",
        options: [
          { id: "zkw_demo", title: "Get Sandbox Demo" },
          { id: "zkw_plans", title: "See All Plans" },
          { id: "back_menu", title: "Main Menu" },
        ],
      },
    },
    {
      id: "zkw_plan_msg",
      type: "message",
      x: 1080,
      y: 560,
      data: {
        text: "*💬 ZKWAConnect Pricing Tiers:*\n\n• *Free Forever*: 1,000 service convos, 1 user, basic inbox.\n• *Starter*: ₹999/mo (10k msgs, broadcasting, API keys).\n• *Business*: ₹2,499/mo (UNLIMITED Chatbot Flows, Multi-Agent, Webhooks).\n• *Enterprise*: ₹4,999/mo (Custom multi-WABA & white-label).\n\nPortal: https://watsapp.zkwaconnect.in",
      },
    },

    // --- TRACK 5: Custom IT & Software Services ---
    {
      id: "cit_info",
      type: "buttons",
      x: 740,
      y: 730,
      data: {
        header: "💻 Custom IT & Software",
        text: "*Zkandavel Infotech — Full-Cycle Software Engineering*\n\nTailored technology solutions designed for your exact business requirements:\n• Web Applications (Next.js, React, Node.js, Python, PostgreSQL)\n• Native & Hybrid Mobile Apps (Flutter, Android & iOS)\n• Enterprise ERP, Billing & Custom CRM Solutions\n• Cloud DevOps (AWS, GCP, CI/CD, Containerization)\n\nReady to turn your idea into production software?",
        footer: "Zkandavel Infotech Private Limited",
        options: [
          { id: "cit_quote", title: "Request Quote" },
          { id: "cit_call", title: "Schedule Call" },
          { id: "back_menu", title: "Main Menu" },
        ],
      },
    },

    // --- TRACK 6: Talk to Human Specialist ---
    {
      id: "human_msg",
      type: "message",
      x: 740,
      y: 900,
      data: {
        text: "Connecting you with a Zkandhavel Infotech solutions consultant now! 🧑‍💼\n\nOur office hours are Mon–Sat (9:30 AM – 6:30 PM IST). Please leave your project details or questions below, and our team will reply directly in this WhatsApp thread.",
      },
    },
    {
      id: "human_handoff",
      type: "handoff",
      x: 1080,
      y: 900,
      data: {
        note: "Customer requested human specialist from Zkandhavel Master Chatbot.",
      },
    },

    // --- SHARED QUALIFICATION & LEAD CAPTURE ---
    {
      id: "ask_requirement",
      type: "question",
      x: 1100,
      y: 350,
      data: {
        text: "Awesome! Please tell us briefly about your business and requirement (for example: \"retail store needing WhatsApp catalog\" or \"mobile app for healthcare\"): ",
        attribute: "lead_requirement",
        validation: "TEXT",
        errorText: "Please enter a brief description of what you are looking for.",
      },
    },
    {
      id: "ask_email",
      type: "question",
      x: 1400,
      y: 350,
      data: {
        text: "Thank you {{name}}! What is the best email address for our solutions team to send you the proposal & demo access?",
        attribute: "email",
        validation: "EMAIL",
        errorText: "That email address doesn't seem valid. Please enter a valid email (e.g. name@company.com):",
      },
    },
    {
      id: "tag_lead",
      type: "tag",
      x: 1700,
      y: 350,
      data: {
        addTags: ["zk-ecosystem-lead", "hot-lead", "multi-product-inquiry"],
        removeTags: [],
      },
    },
    {
      id: "thanks_msg",
      type: "message",
      x: 1980,
      y: 350,
      data: {
        text: "🎉 Thank you {{name}}!\n\nYour request has been prioritized with our senior solutions team. We will contact you at *{{email}}* and right here on WhatsApp within 2–4 business hours.\n\n*Zkandhavel Infotech Private Limited*\nChennai, India · https://zkwaconnect.in",
      },
    },
    {
      id: "master_handoff",
      type: "handoff",
      x: 2260,
      y: 350,
      data: {
        note: "New qualified lead captured via Zkandhavel Infotech Master Chatbot Flow.",
      },
    },
  ],
  edges: [
    // Start -> Menu
    { id: "e_start", from: "start", handle: "next", to: "menu" },

    // Menu options
    { id: "e_m1", from: "menu", handle: "opt:zkcommerce", to: "zkc_info" },
    { id: "e_m2", from: "menu", handle: "opt:zkmetaads", to: "zkm_info" },
    { id: "e_m3", from: "menu", handle: "opt:zkgrowth360", to: "zkg_info" },
    { id: "e_m4", from: "menu", handle: "opt:zkwaconnect", to: "zkw_info" },
    { id: "e_m5", from: "menu", handle: "opt:custom_dev", to: "cit_info" },
    { id: "e_m6", from: "menu", handle: "opt:human_agent", to: "human_msg" },

    // ZKCommerce branches
    { id: "e_zkc_demo", from: "zkc_info", handle: "opt:zkc_demo", to: "ask_requirement" },
    { id: "e_zkc_price", from: "zkc_info", handle: "opt:zkc_pricing", to: "zkc_price_msg" },
    { id: "e_zkc_back", from: "zkc_info", handle: "opt:back_menu", to: "menu" },

    // ZKMetaAds branches
    { id: "e_zkm_audit", from: "zkm_info", handle: "opt:zkm_audit", to: "ask_requirement" },
    { id: "e_zkm_plans", from: "zkm_info", handle: "opt:zkm_plans", to: "zkm_plan_msg" },
    { id: "e_zkm_back", from: "zkm_info", handle: "opt:back_menu", to: "menu" },

    // ZKGrowth360 branches
    { id: "e_zkg_trial", from: "zkg_info", handle: "opt:zkg_trial", to: "ask_requirement" },
    { id: "e_zkg_demo", from: "zkg_info", handle: "opt:zkg_demo", to: "ask_requirement" },
    { id: "e_zkg_back", from: "zkg_info", handle: "opt:back_menu", to: "menu" },

    // ZKWAConnect branches
    { id: "e_zkw_demo", from: "zkw_info", handle: "opt:zkw_demo", to: "ask_requirement" },
    { id: "e_zkw_plans", from: "zkw_info", handle: "opt:zkw_plans", to: "zkw_plan_msg" },
    { id: "e_zkw_back", from: "zkw_info", handle: "opt:back_menu", to: "menu" },

    // Custom IT branches
    { id: "e_cit_quote", from: "cit_info", handle: "opt:cit_quote", to: "ask_requirement" },
    { id: "e_cit_call", from: "cit_info", handle: "opt:cit_call", to: "ask_requirement" },
    { id: "e_cit_back", from: "cit_info", handle: "opt:back_menu", to: "menu" },

    // Human Handoff
    { id: "e_h1", from: "human_msg", handle: "next", to: "human_handoff" },

    // Lead capture chain
    { id: "e_q1", from: "ask_requirement", handle: "next", to: "ask_email" },
    { id: "e_q2", from: "ask_email", handle: "next", to: "tag_lead" },
    { id: "e_q3", from: "tag_lead", handle: "next", to: "thanks_msg" },
    { id: "e_q4", from: "thanks_msg", handle: "next", to: "master_handoff" },
  ],
}

export const FLOW_PRESETS:FlowPreset[] = [
  {
    id: "zk-master-ecosystem",
    name: "Zkandhavel Infotech — Master Multi-Product Ecosystem",
    icon: "🚀",
    description: "Complete flagship flow routing leads across ZKCommerce, ZKMetaAds, ZKGrowth360, ZKWAConnect, and Custom IT/Software Services with lead qualification and team handoff.",
    flow: ZK_MASTER_FLOW,
  },
  {
    id:"it-company-welcome",name:"IT Company & SaaS Welcome",icon:"💻",
    description:"Default welcome for software companies: SaaS products, custom software, apps, cloud & IT support, with lead capture.",
    flow: ZK_MASTER_FLOW,
  },
  {
    id:"welcome-menu",name:"Welcome menu",icon:"👋",
    description:"Greet customers on “hi” and route them with reply buttons.",
    flow:{
      nodes:[
        {id:"start",type:"start",x:40,y:200,data:{triggerType:"KEYWORD",keywords:["hi","hello","hey"],match:"EXACT"}},
        {id:"menu",type:"buttons",x:340,y:160,data:{header:"Welcome!",text:"Hi {{name}} 👋 Thanks for reaching out. What would you like to do?",
          footer:"Reply anytime",options:[{id:"p",title:"View pricing"},{id:"s",title:"Talk to sales"},{id:"t",title:"Track order"}]}},
        {id:"price",type:"message",x:680,y:40,data:{text:"Our plans start at ₹999/month. See all plans: https://example.com/pricing"}},
        {id:"sales",type:"handoff",x:680,y:250,data:{note:"Wants to talk to sales."}},
        {id:"order",type:"question",x:680,y:420,data:{text:"Please share your order ID.",attribute:"order_id",validation:"TEXT",errorText:"Please type your order ID."}},
        {id:"orderAck",type:"message",x:1000,y:420,data:{text:"Thanks! We'll update you on order {{order_id}} shortly."}},
      ],
      edges:[
        {id:"e1",from:"start",handle:"next",to:"menu"},
        {id:"e2",from:"menu",handle:"opt:p",to:"price"},
        {id:"e3",from:"menu",handle:"opt:s",to:"sales"},
        {id:"e4",from:"menu",handle:"opt:t",to:"order"},
        {id:"e5",from:"order",handle:"next",to:"orderAck"},
      ],
    },
  },
  {
    id:"lead-capture",name:"Lead qualification",icon:"🎯",
    description:"Collect name, email and budget, tag the lead and alert your team.",
    flow:{
      nodes:[
        {id:"start",type:"start",x:40,y:160,data:{triggerType:"KEYWORD",keywords:["demo","enquiry","interested"],match:"CONTAINS"}},
        {id:"name",type:"question",x:330,y:140,data:{text:"Great! May I know your name?",attribute:"name",validation:"TEXT",errorText:"Please type your name."}},
        {id:"email",type:"question",x:620,y:140,data:{text:"Thanks {{name}}! What's your email address?",attribute:"email",validation:"EMAIL",errorText:"That email doesn't look right. Please try again."}},
        {id:"budget",type:"buttons",x:910,y:120,data:{text:"What's your monthly budget?",options:[{id:"low",title:"Under ₹10k"},{id:"mid",title:"₹10k – ₹50k"},{id:"high",title:"Above ₹50k"}]}},
        {id:"hot",type:"tag",x:1220,y:40,data:{addTags:["hot-lead"],removeTags:[]}},
        {id:"warm",type:"tag",x:1220,y:260,data:{addTags:["lead"],removeTags:[]}},
        {id:"handoff",type:"handoff",x:1500,y:40,data:{note:"High-budget lead."}},
        {id:"thanks",type:"message",x:1500,y:260,data:{text:"Thank you {{name}}! Our team will reach out to you at {{email}}."}},
      ],
      edges:[
        {id:"e1",from:"start",handle:"next",to:"name"},
        {id:"e2",from:"name",handle:"next",to:"email"},
        {id:"e3",from:"email",handle:"next",to:"budget"},
        {id:"e4",from:"budget",handle:"opt:high",to:"hot"},
        {id:"e5",from:"budget",handle:"opt:mid",to:"warm"},
        {id:"e6",from:"budget",handle:"opt:low",to:"warm"},
        {id:"e7",from:"hot",handle:"next",to:"handoff"},
        {id:"e8",from:"warm",handle:"next",to:"thanks"},
      ],
    },
  },
  {
    id:"faq",name:"FAQ list menu",icon:"❓",
    description:"Answer common questions from a list menu, 24×7.",
    flow:{
      nodes:[
        {id:"start",type:"start",x:40,y:200,data:{triggerType:"KEYWORD",keywords:["help","faq","menu"],match:"EXACT"}},
        {id:"list",type:"list",x:330,y:120,data:{text:"Choose a topic and we'll answer right away.",buttonLabel:"See topics",
          options:[{id:"hours",title:"Store hours"},{id:"ship",title:"Shipping",description:"Delivery times and charges"},
            {id:"refund",title:"Returns & refunds"},{id:"agent",title:"Talk to a person"}]}},
        {id:"a1",type:"message",x:680,y:20,data:{text:"We're open Monday–Saturday, 10 AM to 7 PM."}},
        {id:"a2",type:"message",x:680,y:180,data:{text:"Orders ship in 1–2 business days. Delivery is free above ₹499."}},
        {id:"a3",type:"message",x:680,y:340,data:{text:"You can return items within 7 days. Refunds reach you in 5–7 business days."}},
        {id:"a4",type:"handoff",x:680,y:500,data:{note:"Asked for an agent from the FAQ menu."}},
      ],
      edges:[
        {id:"e1",from:"start",handle:"next",to:"list"},
        {id:"e2",from:"list",handle:"opt:hours",to:"a1"},
        {id:"e3",from:"list",handle:"opt:ship",to:"a2"},
        {id:"e4",from:"list",handle:"opt:refund",to:"a3"},
        {id:"e5",from:"list",handle:"opt:agent",to:"a4"},
      ],
    },
  },
]
