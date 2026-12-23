import type { FlowGraph } from "@/lib/flows/types"

export type FlowPreset = { id:string; name:string; icon:string; description:string; flow:FlowGraph; workspaceSlugs?: string[] }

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

const MURUGA_HOMECARE_FLOW: FlowGraph = {
  nodes: [
    { id: "start", type: "start", x: 40, y: 360, data: { triggerType: "WELCOME" } },
    { id: "welcome", type: "buttons", x: 340, y: 330, data: {
      header: "Muruga Homecare Service",
      text: "Vanakkam {{name}}! Welcome to Muruga Homecare Service. Are you looking for care at home, or are you looking for a job?\n\nCall / WhatsApp: +91 8925677119\nmurugahomecareservice@gmail.com · murugahomecare.com",
      footer: "Care at home, with divine blessings",
      options: [{ id: "service", title: "Need a service" }, { id: "job", title: "Looking for a job" }],
    } },
    { id: "service_request_consent", type: "buttons", x: 590, y: 100, data: {
      text: "Before we collect your service requirements, do you agree that Muruga Homecare may use them to respond to this enquiry?",
      options: [{ id: "agree", title: "Yes, continue" }, { id: "decline", title: "No, thanks" }],
    } },
    { id: "service_request_consent_yes", type: "setAttribute", x: 850, y: 40, data: { attribute: "service_contact_consent", value: "YES" } },
    { id: "service_request_consent_no", type: "message", x: 850, y: 160, data: { text: "Understood. We will not collect service details in this chat. You can contact Muruga Homecare directly at +91 8925677119." } },
    { id: "service_request_consent_end", type: "end", x: 1100, y: 160, data: {} },
    { id: "job_request_consent", type: "buttons", x: 590, y: 700, data: {
      text: "Before we collect your application details, do you agree that Muruga Homecare may use them to respond to this job enquiry?",
      options: [{ id: "agree", title: "Yes, continue" }, { id: "decline", title: "No, thanks" }],
    } },
    { id: "job_request_consent_yes", type: "setAttribute", x: 850, y: 640, data: { attribute: "service_contact_consent", value: "YES" } },
    { id: "job_request_consent_no", type: "message", x: 850, y: 760, data: { text: "Understood. We will not collect application details in this chat. You can contact Muruga Homecare directly at +91 8925677119." } },
    { id: "job_request_consent_end", type: "end", x: 1100, y: 760, data: {} },
    { id: "service_name", type: "question", x: 680, y: -120, data: {
      text: "May I know your name so our care team can address you?", attribute: "name", validation: "TEXT",
      errorText: "Please share your name.",
    } },
    { id: "job_name", type: "question", x: 680, y: 820, data: {
      text: "May I know your full name for the job application?", attribute: "name", validation: "TEXT",
      errorText: "Please share your name.",
    } },
    { id: "service_kind", type: "list", x: 680, y: 100, data: {
      text: "Which service category do you need?",
      buttonLabel: "Choose service",
      options: [
        { id: "home_care", title: "Home Care", description: "Cook, baby care or maid" },
        { id: "home_nursing", title: "Home Nursing", description: "Elderly care or home nursing" },
      ],
    } },
    { id: "home_care_type", type: "list", x: 1000, y: 20, data: {
      text: "Please choose the Home Care service you need.", buttonLabel: "Home Care options",
      options: [{ id: "cook", title: "Cook" }, { id: "baby_care", title: "Baby Care" }, { id: "maid", title: "Maid" }],
    } },
    { id: "nursing_type", type: "list", x: 1000, y: 230, data: {
      text: "Please choose the Home Nursing service you need.", buttonLabel: "Nursing options",
      options: [{ id: "elderly_care", title: "Elderly Care" }, { id: "home_nursing", title: "Home Nursing" }, { id: "physiotherapy", title: "Physiotherapy" }],
    } },
    { id: "cook_meal", type: "list", x: 1320, y: 330, data: {
      text: "What type of meals do you need cooked?", buttonLabel: "Choose meals",
      options: [{ id: "vegetarian", title: "Vegetarian" }, { id: "non_vegetarian", title: "Non-vegetarian" }, { id: "both", title: "Both" }],
    } },
    { id: "cook_meal_vegetarian", type: "setAttribute", x: 1530, y: 250, data: { attribute: "meal_preference", value: "Vegetarian" } },
    { id: "cook_meal_nonveg", type: "setAttribute", x: 1530, y: 350, data: { attribute: "meal_preference", value: "Non-vegetarian" } },
    { id: "cook_meal_both", type: "setAttribute", x: 1530, y: 450, data: { attribute: "meal_preference", value: "Both" } },
    { id: "cook_family_size", type: "question", x: 1760, y: 330, data: {
      text: "How many people are in your family?", attribute: "family_size", validation: "NUMBER",
      errorText: "Please enter the number of people in your family.",
    } },
    { id: "cook_timing", type: "list", x: 1980, y: 330, data: {
      text: "Which cooking timing do you prefer?", buttonLabel: "Choose timing",
      options: [{ id: "morning", title: "Morning" }, { id: "afternoon", title: "Afternoon" }, { id: "evening", title: "Evening" }],
    } },
    { id: "cook_timing_morning", type: "setAttribute", x: 2190, y: 230, data: { attribute: "preferred_timing", value: "Morning" } },
    { id: "cook_timing_afternoon", type: "setAttribute", x: 2190, y: 330, data: { attribute: "preferred_timing", value: "Afternoon" } },
    { id: "cook_timing_evening", type: "setAttribute", x: 2190, y: 430, data: { attribute: "preferred_timing", value: "Evening" } },
    { id: "cook_dietary_needs", type: "question", x: 2410, y: 330, data: {
      text: "Do you have any dietary needs or restrictions? Type None if there are none.", attribute: "dietary_needs", validation: "TEXT",
      errorText: "Please share any dietary needs, or type None.",
    } },
    { id: "baby_requirements", type: "question", x: 1320, y: 470, data: {
      text: "How old is the baby, and what care is needed? Mention any special care needs for our team to review.", attribute: "service_requirements", validation: "TEXT",
      errorText: "Please share the baby's age and the care needed.",
    } },
    { id: "baby_days", type: "list", x: 1550, y: 520, data: {
      text: "How many days per week do you need Baby Care? This is optional; choose Decide later if unsure.", buttonLabel: "Days per week",
      options: [
        { id: "day_1", title: "1 day" }, { id: "day_2", title: "2 days" }, { id: "day_3", title: "3 days" }, { id: "day_4", title: "4 days" },
        { id: "day_5", title: "5 days" }, { id: "day_6", title: "6 days" }, { id: "day_7", title: "7 days" }, { id: "later", title: "Decide later" },
      ],
    } },
    ...[1, 2, 3, 4, 5, 6, 7].map(day => ({ id: `baby_days_${day}`, type: "setAttribute" as const, x: 1740, y: 410 + day * 55,
      data: { attribute: "days_per_week", value: String(day) } })),
    { id: "baby_days_later", type: "setAttribute", x: 1740, y: 900, data: { attribute: "days_per_week", value: "Decide later" } },
    { id: "maid_requirements", type: "question", x: 1320, y: 610, data: {
      text: "What household duties are needed (cleaning, laundry, utensils or other)? Please include hours, preferred timings, days per week and household size.", attribute: "service_requirements", validation: "TEXT",
      errorText: "Please describe the duties and preferred schedule.",
    } },
    { id: "elderly_requirements", type: "question", x: 1320, y: 750, data: {
      text: "Please describe the daily living support and schedule needed. Do not send diagnoses, medical records or sensitive health details here. A qualified agency staff member will coordinate any necessary care details privately.", attribute: "service_requirements", validation: "TEXT",
      errorText: "Please describe the daily living support and preferred schedule.",
    } },
    { id: "nurse_requirements", type: "question", x: 1320, y: 890, data: {
      text: "Please share the type of home nursing support and preferred schedule in general terms. Do not send diagnoses, medical records or detailed health information here. A qualified team member will coordinate sensitive details privately.", attribute: "service_requirements", validation: "TEXT",
      errorText: "Please describe the general support and preferred schedule.",
    } },
    { id: "physio_requirements", type: "question", x: 1320, y: 1030, data: {
      text: "Physiotherapy is part-time only. Please share your preferred visit schedule in general terms. Do not send diagnoses or medical records here; a qualified physiotherapist will coordinate necessary details privately.", attribute: "service_requirements", validation: "TEXT",
      errorText: "Please share your preferred part-time visit schedule.",
    } },
    { id: "service_duration", type: "list", x: 2650, y: 120, data: {
      text: "What care arrangement and hours do you need?", buttonLabel: "Choose hours",
      options: [
        { id: "part_2", title: "Part-time · 2 hrs" }, { id: "part_4", title: "Part-time · 4 hrs" }, { id: "part_6", title: "Part-time · 6 hrs" },
        { id: "full_8", title: "Full-time · 8 hrs" }, { id: "full_10", title: "Full-time · 10 hrs" }, { id: "full_12", title: "Full-time · 12 hrs" },
        { id: "home_stay", title: "Home stay · 24 hrs" },
      ],
    } },
    ...[
      ["part_2", "Part-time (2 hours)"], ["part_4", "Part-time (4 hours)"], ["part_6", "Part-time (6 hours)"],
      ["full_8", "Full-time (8 hours)"], ["full_10", "Full-time (10 hours)"], ["full_12", "Full-time (12 hours)"], ["home_stay", "Home stay (live-in, 24 hours)"],
    ].map(([id, value], index) => ({ id: `duration_${id}`, type: "setAttribute" as const, x: 2850, y: index * 95,
      data: { attribute: "service_shift", value } })),
    { id: "physio_duration", type: "list", x: 1800, y: 1030, data: {
      text: "Physiotherapy is part-time only. How many hours per visit do you need?", buttonLabel: "Part-time hours",
      options: [{ id: "physio_2", title: "2 hours" }, { id: "physio_4", title: "4 hours" }, { id: "physio_6", title: "6 hours" }],
    } },
    ...[["physio_2", "Part-time (2 hours)"], ["physio_4", "Part-time (4 hours)"], ["physio_6", "Part-time (6 hours)"]]
      .map(([id, value], index) => ({ id: `save_${id}`, type: "setAttribute" as const, x: 2020, y: 950 + index * 90,
        data: { attribute: "service_shift", value } })),
    { id: "service_area", type: "question", x: 1800, y: 120, data: {
      text: "Which area or locality in Chennai needs the service?", attribute: "service_area", validation: "TEXT",
      errorText: "Please share the area or locality.",
    } },
    { id: "service_start", type: "list", x: 2100, y: 120, data: {
      text: "When would you like the service to start?", buttonLabel: "Choose start time",
      options: [
        { id: "immediate", title: "Immediate" }, { id: "two_three_days", title: "In 2–3 days" },
        { id: "one_week", title: "In 1 week" }, { id: "ten_days", title: "In 10 days" },
        { id: "one_month", title: "In 1 month" }, { id: "just_enquiry", title: "Just enquiry" },
      ],
    } },
    ...[
      ["immediate", "Immediate"], ["two_three_days", "In 2–3 days"], ["one_week", "In 1 week"],
      ["ten_days", "In 10 days"], ["one_month", "In 1 month"], ["just_enquiry", "Just enquiry"],
    ].map(([id, value], index) => ({ id: `save_start_${id}`, type: "setAttribute" as const, x: 2300, y: index * 85,
      data: { attribute: "service_start_date", value } })),
    { id: "service_tag", type: "tag", x: 2700, y: 120, data: { addTags: ["muruga-homecare", "customer-enquiry"], removeTags: [] } },
    { id: "service_status", type: "setAttribute", x: 2840, y: 280, data: { attribute: "lead_status", value: "New" } },
    { id: "service_ack", type: "message", x: 2980, y: 120, data: {
      text: "Thank you {{name}}. We have recorded your {{service_category}} enquiry for {{service_subcategory}} ({{service_shift}}) in {{service_area}}. A Muruga Homecare team member will follow up on WhatsApp to discuss availability and pricing. Call +91 8925677119.",
    } },
    { id: "service_marketing_consent", type: "buttons", x: 3070, y: 120, data: {
      text: "Optional: May we send you occasional homecare service updates and offers on WhatsApp? This choice does not affect your enquiry.",
      options: [{ id: "yes", title: "Yes, I agree" }, { id: "no", title: "No, thanks" }],
    } },
    { id: "service_consent_yes", type: "setAttribute", x: 3210, y: 60, data: { attribute: "marketing_consent", value: "YES" } },
    { id: "service_consent_no", type: "setAttribute", x: 3210, y: 180, data: { attribute: "marketing_consent", value: "NO" } },
    { id: "service_handoff", type: "handoff", x: 3120, y: 120, data: { note: "New Muruga Homecare customer enquiry. Review service category, subcategory, shift, area, start date and care requirements; follow up with availability and quotation." } },
    { id: "job_kind", type: "list", x: 680, y: 650, data: {
      text: "Which role are you applying for?", buttonLabel: "Choose a role",
      options: [
        { id: "job_cook", title: "Cook" }, { id: "job_baby_care", title: "Baby Care" },
        { id: "job_maid", title: "Maid" }, { id: "job_elderly_care", title: "Elderly Care" },
        { id: "job_nurse", title: "Home Nursing" }, { id: "job_physio", title: "Physiotherapy" },
      ],
    } },
    { id: "job_experience", type: "question", x: 1320, y: 650, data: {
      text: "Are you a fresher or experienced? Share your years of experience, previous work details and a reference if available.", attribute: "job_experience", validation: "TEXT",
      errorText: "Please share your experience, or type 0 if you are new to this work.",
    } },
    { id: "job_area", type: "question", x: 1620, y: 650, data: {
      text: "Which area do you currently live in, and which locations can you work in?", attribute: "job_area", validation: "TEXT",
      errorText: "Please share your area or locality.",
    } },
    { id: "job_age", type: "question", x: 1450, y: 810, data: {
      text: "What is your age? Please enter your age in years. The agency will verify that applicants meet the legal working age.", attribute: "job_age", validation: "NUMBER",
      errorText: "Please enter your age in years.",
    } },
    { id: "job_availability", type: "buttons", x: 1920, y: 650, data: {
      text: "What type of work are you available for?",
      options: [{ id: "job_parttime", title: "Part-time" }, { id: "job_fulltime", title: "Full-time" }, { id: "job_livein", title: "Live-in" }],
    } },
    { id: "job_shift_parttime", type: "setAttribute", x: 2120, y: 490, data: { attribute: "job_availability", value: "Part-time" } },
    { id: "job_shift_fulltime", type: "setAttribute", x: 2120, y: 610, data: { attribute: "job_availability", value: "Full-time" } },
    { id: "job_shift_livein", type: "setAttribute", x: 2120, y: 730, data: { attribute: "job_availability", value: "Live-in" } },
    { id: "job_languages", type: "question", x: 2420, y: 650, data: {
      text: "Which languages do you speak?", attribute: "job_languages", validation: "TEXT",
      errorText: "Please list the languages you speak.",
    } },
    { id: "job_expected_salary", type: "question", x: 2580, y: 820, data: {
      text: "What monthly salary or pay range do you expect?", attribute: "job_expected_salary", validation: "TEXT",
      errorText: "Please share your expected salary or pay range.",
    } },
    { id: "job_joining_date", type: "question", x: 2840, y: 950, data: {
      text: "When could you start a suitable job?", attribute: "job_joining_date", validation: "TEXT",
      errorText: "Please share your earliest joining date.",
    } },
    { id: "job_tag", type: "tag", x: 2720, y: 650, data: { addTags: ["muruga-homecare", "job-seeker"], removeTags: [] } },
    { id: "job_status", type: "setAttribute", x: 2860, y: 820, data: { attribute: "lead_status", value: "Registered" } },
    { id: "job_verification", type: "setAttribute", x: 3000, y: 820, data: { attribute: "verification_status", value: "Pending" } },
    { id: "job_ack", type: "message", x: 3000, y: 650, data: {
      text: "Thank you {{name}}. Your application for {{job_role}} has been recorded. Our team will contact you on this WhatsApp number if a suitable placement is available.",
    } },
    { id: "job_marketing_consent", type: "buttons", x: 3130, y: 650, data: {
      text: "Optional: May we send you occasional homecare job and service updates on WhatsApp? This choice does not affect your application.",
      options: [{ id: "yes", title: "Yes, I agree" }, { id: "no", title: "No, thanks" }],
    } },
    { id: "job_consent_yes", type: "setAttribute", x: 3270, y: 590, data: { attribute: "marketing_consent", value: "YES" } },
    { id: "job_consent_no", type: "setAttribute", x: 3270, y: 710, data: { attribute: "marketing_consent", value: "NO" } },
    { id: "job_handoff", type: "handoff", x: 3300, y: 650, data: { note: "New Muruga Homecare job seeker. Review requested role, experience, work area, availability and languages; contact applicant about suitable placements." } },
    ...[
      ["save_cook", "service_category", "Home Care", 0], ["save_baby", "service_category", "Home Care", 1], ["save_maid", "service_category", "Home Care", 2],
      ["save_elderly", "service_category", "Home Nursing", 3], ["save_nurse", "service_category", "Home Nursing", 4], ["save_physio", "service_category", "Home Nursing", 5],
      ["save_sub_cook", "service_subcategory", "Cook", 0], ["save_sub_baby", "service_subcategory", "Baby Care", 1], ["save_sub_maid", "service_subcategory", "Maid", 2],
      ["save_sub_elderly", "service_subcategory", "Elderly Care", 3], ["save_sub_nurse", "service_subcategory", "Home Nursing", 4], ["save_sub_physio", "service_subcategory", "Physiotherapy (part-time only)", 5],
      ["save_job_cook", "job_role", "Cook", 6], ["save_job_baby", "job_role", "Baby Care", 7], ["save_job_maid", "job_role", "Maid", 8],
      ["save_job_elderly", "job_role", "Elderly Care", 9], ["save_job_nurse", "job_role", "Home Nursing", 10], ["save_job_physio", "job_role", "Physiotherapy", 11],
    ].map(([id, attribute, value, index]) => ({ id: String(id), type: "setAttribute" as const, x: 1000, y: 900 + Number(index) * 110,
      data: { attribute: String(attribute), value: String(value) } })),
  ],
  edges: [
    { id: "e_start", from: "start", handle: "next", to: "welcome" },
    { id: "e_customer", from: "welcome", handle: "opt:service", to: "service_request_consent" },
    { id: "e_customer_consent_yes", from: "service_request_consent", handle: "opt:agree", to: "service_request_consent_yes" },
    { id: "e_customer_consent_no", from: "service_request_consent", handle: "opt:decline", to: "service_request_consent_no" },
    { id: "e_customer_consent_continue", from: "service_request_consent_yes", handle: "next", to: "service_name" },
    { id: "e_customer_consent_stop", from: "service_request_consent_no", handle: "next", to: "service_request_consent_end" },
    { id: "e_customer_name", from: "service_name", handle: "next", to: "service_kind" },
    { id: "e_applicant", from: "welcome", handle: "opt:job", to: "job_request_consent" },
    { id: "e_applicant_consent_yes", from: "job_request_consent", handle: "opt:agree", to: "job_request_consent_yes" },
    { id: "e_applicant_consent_no", from: "job_request_consent", handle: "opt:decline", to: "job_request_consent_no" },
    { id: "e_applicant_consent_continue", from: "job_request_consent_yes", handle: "next", to: "job_name" },
    { id: "e_applicant_consent_stop", from: "job_request_consent_no", handle: "next", to: "job_request_consent_end" },
    { id: "e_applicant_name", from: "job_name", handle: "next", to: "job_kind" },
    { id: "e_homecare", from: "service_kind", handle: "opt:home_care", to: "home_care_type" },
    { id: "e_nursing", from: "service_kind", handle: "opt:home_nursing", to: "nursing_type" },
    ...[
      ["cook", "home_care_type", "cook", "save_cook", "save_sub_cook"], ["baby", "home_care_type", "baby_care", "save_baby", "save_sub_baby"],
      ["maid", "home_care_type", "maid", "save_maid", "save_sub_maid"], ["elderly", "nursing_type", "elderly_care", "save_elderly", "save_sub_elderly"],
      ["nurse", "nursing_type", "home_nursing", "save_nurse", "save_sub_nurse"], ["physio", "nursing_type", "physiotherapy", "save_physio", "save_sub_physio"],
    ].flatMap(([key, from, option, categoryNode, subNode]) => [
      { id: `e_${key}_pick`, from, handle: `opt:${option}`, to: categoryNode },
      { id: `e_${key}_sub`, from: categoryNode, handle: "next", to: subNode },
      { id: `e_${key}_details`, from: subNode, handle: "next", to: key === "cook" ? "cook_meal" : `${key}_requirements` },
      ...(key === "cook" ? [] : key === "physio"
        ? [{ id: "e_physio_to_duration", from: "physio_requirements", handle: "next", to: "physio_duration" }]
        : key === "baby"
          ? [{ id: "e_baby_to_days", from: "baby_requirements", handle: "next", to: "baby_days" }]
          : [{ id: `e_${key}_duration`, from: `${key}_requirements`, handle: "next", to: "service_duration" }]),
    ]),
    ...["vegetarian", "non_vegetarian", "both"].map(choice => ({ id: `e_cook_meal_${choice}`, from: "cook_meal", handle: `opt:${choice}`, to: `cook_meal_${choice === "non_vegetarian" ? "nonveg" : choice}` })),
    ...["vegetarian", "nonveg", "both"].map(choice => ({ id: `e_cook_meal_${choice}_family`, from: `cook_meal_${choice}`, handle: "next", to: "cook_family_size" })),
    { id: "e_cook_family_timing", from: "cook_family_size", handle: "next", to: "cook_timing" },
    ...["morning", "afternoon", "evening"].map(choice => ({ id: `e_cook_timing_${choice}`, from: "cook_timing", handle: `opt:${choice}`, to: `cook_timing_${choice}` })),
    ...["morning", "afternoon", "evening"].map(choice => ({ id: `e_cook_timing_${choice}_diet`, from: `cook_timing_${choice}`, handle: "next", to: "cook_dietary_needs" })),
    { id: "e_cook_diet_to_duration", from: "cook_dietary_needs", handle: "next", to: "service_duration" },
    ...[1, 2, 3, 4, 5, 6, 7].map(day => ({ id: `e_baby_days_${day}`, from: "baby_days", handle: `opt:day_${day}`, to: `baby_days_${day}` })),
    { id: "e_baby_days_later", from: "baby_days", handle: "opt:later", to: "baby_days_later" },
    ...[1, 2, 3, 4, 5, 6, 7].map(day => ({ id: `e_baby_days_${day}_duration`, from: `baby_days_${day}`, handle: "next", to: "service_duration" })),
    { id: "e_baby_later_duration", from: "baby_days_later", handle: "next", to: "service_duration" },
    ...["part_2", "part_4", "part_6", "full_8", "full_10", "full_12", "home_stay"].map(option => ({ id: `e_duration_${option}`, from: "service_duration", handle: `opt:${option}`, to: `duration_${option}` })),
    ...["part_2", "part_4", "part_6", "full_8", "full_10", "full_12", "home_stay"].map(option => ({ id: `e_duration_${option}_area`, from: `duration_${option}`, handle: "next", to: "service_area" })),
    ...["physio_2", "physio_4", "physio_6"].map(option => ({ id: `e_physio_${option}`, from: "physio_duration", handle: `opt:${option}`, to: `save_${option}` })),
    ...["physio_2", "physio_4", "physio_6"].map(option => ({ id: `e_physio_${option}_area`, from: `save_${option}`, handle: "next", to: "service_area" })),
    { id: "e_area", from: "service_area", handle: "next", to: "service_start" },
    ...["immediate", "two_three_days", "one_week", "ten_days", "one_month", "just_enquiry"].map(option => ({
      id: `e_start_${option}`, from: "service_start", handle: `opt:${option}`, to: `save_start_${option}` })),
    ...["immediate", "two_three_days", "one_week", "ten_days", "one_month", "just_enquiry"].map(option => ({
      id: `e_start_${option}_tag`, from: `save_start_${option}`, handle: "next", to: "service_tag" })),
    { id: "e_service_tag", from: "service_tag", handle: "next", to: "service_status" },
    { id: "e_service_status", from: "service_status", handle: "next", to: "service_ack" },
    { id: "e_service_consent", from: "service_ack", handle: "next", to: "service_marketing_consent" },
    { id: "e_service_consent_yes", from: "service_marketing_consent", handle: "opt:yes", to: "service_consent_yes" },
    { id: "e_service_consent_no", from: "service_marketing_consent", handle: "opt:no", to: "service_consent_no" },
    { id: "e_service_consent_yes_handoff", from: "service_consent_yes", handle: "next", to: "service_handoff" },
    { id: "e_service_consent_no_handoff", from: "service_consent_no", handle: "next", to: "service_handoff" },
    ...[
      ["cook", "job_cook", "save_job_cook"], ["baby", "job_baby_care", "save_job_baby"], ["maid", "job_maid", "save_job_maid"],
      ["elderly", "job_elderly_care", "save_job_elderly"], ["nurse", "job_nurse", "save_job_nurse"], ["physio", "job_physio", "save_job_physio"],
    ].map(([key, option, node]) => ({ id: `e_job_${key}_pick`, from: "job_kind", handle: `opt:${option}`, to: node })),
    ...["cook", "baby", "maid", "elderly", "nurse", "physio"].map(key => ({ id: `e_job_${key}_exp`, from: `save_job_${key}`, handle: "next", to: "job_experience" })),
    { id: "e_job_area", from: "job_experience", handle: "next", to: "job_area" },
    { id: "e_job_age", from: "job_area", handle: "next", to: "job_age" },
    { id: "e_job_availability", from: "job_age", handle: "next", to: "job_availability" },
    { id: "e_job_shift_parttime", from: "job_availability", handle: "opt:job_parttime", to: "job_shift_parttime" },
    { id: "e_job_shift_fulltime", from: "job_availability", handle: "opt:job_fulltime", to: "job_shift_fulltime" },
    { id: "e_job_shift_livein", from: "job_availability", handle: "opt:job_livein", to: "job_shift_livein" },
    { id: "e_job_shift_parttime_lang", from: "job_shift_parttime", handle: "next", to: "job_languages" },
    { id: "e_job_shift_fulltime_lang", from: "job_shift_fulltime", handle: "next", to: "job_languages" },
    { id: "e_job_shift_livein_lang", from: "job_shift_livein", handle: "next", to: "job_languages" },
    { id: "e_job_lang_salary", from: "job_languages", handle: "next", to: "job_expected_salary" },
    { id: "e_job_salary_joining", from: "job_expected_salary", handle: "next", to: "job_joining_date" },
    { id: "e_job_tag", from: "job_joining_date", handle: "next", to: "job_tag" },
    { id: "e_job_tag_status", from: "job_tag", handle: "next", to: "job_status" },
    { id: "e_job_verification", from: "job_status", handle: "next", to: "job_verification" },
    { id: "e_job_ack", from: "job_verification", handle: "next", to: "job_ack" },
    { id: "e_job_consent", from: "job_ack", handle: "next", to: "job_marketing_consent" },
    { id: "e_job_consent_yes", from: "job_marketing_consent", handle: "opt:yes", to: "job_consent_yes" },
    { id: "e_job_consent_no", from: "job_marketing_consent", handle: "opt:no", to: "job_consent_no" },
    { id: "e_job_consent_yes_handoff", from: "job_consent_yes", handle: "next", to: "job_handoff" },
    { id: "e_job_consent_no_handoff", from: "job_consent_no", handle: "next", to: "job_handoff" },
  ],
}

const SAI_MANGALA_HOMECARE_FLOW: FlowGraph = JSON.parse(JSON.stringify(MURUGA_HOMECARE_FLOW)
  .replaceAll("Muruga Homecare Service", "Sai Mangala Homecare Service")
  .replaceAll("Muruga Homecare", "Sai Mangala Homecare")
  .replaceAll("muruga-homecare", "saimangala-homecare")
  .replaceAll("+91 8925677119", "+91 7358120119")
  .replaceAll("murugahomecareservice@gmail.com", "saimangalahomecare@gmail.com")
  .replaceAll("murugahomecare.com", "saimangalahomecare.com")) as FlowGraph

export const FLOW_PRESETS:FlowPreset[] = [
  {
    id: "sai-mangala-homecare",
    name: "Sai Mangala Homecare Service & Job Enquiry",
    icon: "🏠",
    description: "Separate customer care enquiries from job applications for Sai Mangala, with its own contact details and workspace tags.",
    flow: SAI_MANGALA_HOMECARE_FLOW,
    workspaceSlugs: ["sai-mangala-homecare", "sai-mangala-homecare-service"],
  },
  {
    id: "muruga-homecare",
    name: "Muruga Homecare Service & Job Enquiry",
    icon: "🏠",
    description: "Separate customer care enquiries from job applications, capture service or applicant details, and hand each lead to staff.",
    flow: MURUGA_HOMECARE_FLOW,
    workspaceSlugs: ["muruga-homecare", "muruga-homecare-service"],
  },
  {
    id: "zk-master-ecosystem",
    name: "Zkandhavel Infotech — Master Multi-Product Ecosystem",
    icon: "🚀",
    description: "Complete flagship flow routing leads across ZKCommerce, ZKMetaAds, ZKGrowth360, ZKWAConnect, and Custom IT/Software Services with lead qualification and team handoff.",
    flow: ZK_MASTER_FLOW,
    workspaceSlugs: ["zkandavel-infotech"],
  },
  {
    id:"it-company-welcome",name:"IT Company & SaaS Welcome",icon:"💻",
    description:"Default welcome for software companies: SaaS products, custom software, apps, cloud & IT support, with lead capture.",
    flow: ZK_MASTER_FLOW,
    workspaceSlugs: ["zkandavel-infotech"],
  },
  {
    id:"welcome-menu",name:"Welcome menu",icon:"👋",
    description:"Greet customers on “hi” and route them with reply buttons.",
    flow:{
      nodes:[
        {id:"start",type:"start",x:40,y:200,data:{triggerType:"KEYWORD",keywords:["hi","hello","hey"],match:"EXACT"}},
        {id:"menu",type:"buttons",x:340,y:160,data:{header:"Welcome!",text:"Hi {{name}} 👋 Thanks for reaching out. What would you like to do?",
          footer:"Reply anytime",options:[{id:"p",title:"View pricing"},{id:"s",title:"Talk to sales"},{id:"t",title:"Track order"}]}},
        {id:"price",type:"message",x:680,y:40,data:{text:"Thanks for your interest in our plans. Please contact our team to get current pricing and a recommendation for your business."}},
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
  {
    id:"smb-appointment-request",name:"Appointment request & team handoff",icon:"📅",
    description:"Collect the service, preferred date and time, then route the request to a teammate to confirm availability.",
    flow:{
      nodes:[
        {id:"start",type:"start",x:40,y:180,data:{triggerType:"KEYWORD",keywords:["appointment","book","booking","schedule"],match:"CONTAINS"}},
        {id:"service",type:"question",x:330,y:160,data:{text:"What service would you like to book?",attribute:"appointment_service",validation:"TEXT",errorText:"Please tell us which service you need."}},
        {id:"date",type:"question",x:650,y:160,data:{text:"What date would you prefer? Our team will confirm availability.",attribute:"appointment_date",validation:"TEXT",errorText:"Please send your preferred date."}},
        {id:"time",type:"question",x:970,y:160,data:{text:"What time works best for you?",attribute:"appointment_time",validation:"TEXT",errorText:"Please send your preferred time."}},
        {id:"confirm",type:"message",x:1290,y:120,data:{text:"Thanks {{name}}. We received your {{appointment_service}} request for {{appointment_date}} at {{appointment_time}}. A team member will confirm availability here."}},
        {id:"handoff",type:"handoff",x:1610,y:120,data:{note:"Please check this appointment request and confirm service availability and timing with the customer."}},
      ],
      edges:[
        {id:"e1",from:"start",handle:"next",to:"service"},
        {id:"e2",from:"service",handle:"next",to:"date"},
        {id:"e3",from:"date",handle:"next",to:"time"},
        {id:"e4",from:"time",handle:"next",to:"confirm"},
        {id:"e5",from:"confirm",handle:"next",to:"handoff"},
      ],
    },
  },
  {
    id:"smb-order-status",name:"Order status request",icon:"📦",
    description:"Capture an order reference, acknowledge the request without inventing delivery data, and hand it to your team.",
    flow:{
      nodes:[
        {id:"start",type:"start",x:40,y:180,data:{triggerType:"KEYWORD",keywords:["order status","track order","order update","where is my order"],match:"CONTAINS"}},
        {id:"order",type:"question",x:360,y:160,data:{text:"Please share your order number so our team can check its latest status.",attribute:"order_reference",validation:"TEXT",errorText:"Please enter the order number from your confirmation."}},
        {id:"ack",type:"message",x:700,y:160,data:{text:"Thanks {{name}}. We have your request for order {{order_reference}}. Our team will check the current status and reply here."}},
        {id:"handoff",type:"handoff",x:1040,y:160,data:{note:"Check the order system for the customer's order reference and send an accurate status update."}},
      ],
      edges:[
        {id:"e1",from:"start",handle:"next",to:"order"},
        {id:"e2",from:"order",handle:"next",to:"ack"},
        {id:"e3",from:"ack",handle:"next",to:"handoff"},
      ],
    },
  },
  {
    id:"smb-new-lead",name:"New enquiry & lead follow-up",icon:"🎯",
    description:"Collect a short description and urgency, tag the lead, and assign a teammate for a personal follow-up.",
    flow:{
      nodes:[
        {id:"start",type:"start",x:40,y:180,data:{triggerType:"KEYWORD",keywords:["enquiry","quote","pricing","interested","call me"],match:"CONTAINS"}},
        {id:"need",type:"question",x:350,y:160,data:{text:"What product or service are you interested in?",attribute:"lead_requirement",validation:"TEXT",errorText:"Please briefly describe what you need."}},
        {id:"urgency",type:"buttons",x:680,y:130,data:{text:"When would you like to discuss this?",options:[{id:"soon",title:"Today / tomorrow"},{id:"week",title:"This week"},{id:"later",title:"Just exploring"}]}},
        {id:"hot",type:"tag",x:1010,y:20,data:{addTags:["smb-new-lead","smb-priority-lead"],removeTags:[]}},
        {id:"warm",type:"tag",x:1010,y:230,data:{addTags:["smb-new-lead"],removeTags:[]}},
        {id:"handoff",type:"handoff",x:1340,y:120,data:{note:"Review this new enquiry, check the customer's stated requirement and urgency, then assign a salesperson to follow up."}},
      ],
      edges:[
        {id:"e1",from:"start",handle:"next",to:"need"},
        {id:"e2",from:"need",handle:"next",to:"urgency"},
        {id:"e3",from:"urgency",handle:"opt:soon",to:"hot"},
        {id:"e4",from:"urgency",handle:"opt:week",to:"warm"},
        {id:"e5",from:"urgency",handle:"opt:later",to:"warm"},
        {id:"e6",from:"hot",handle:"next",to:"handoff"},
        {id:"e7",from:"warm",handle:"next",to:"handoff"},
      ],
    },
  },
]
