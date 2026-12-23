export type CountryLocation = {
  code: string
  name: string
  subdivisions: Record<string, string[]>
}

// Common billing locations for the countries currently offered during signup.
// "Other" remains available in the form for localities absent from this list.
export const BUSINESS_LOCATIONS: CountryLocation[] = [
  {
    code: "IN",
    name: "India",
    subdivisions: {
      "Andhra Pradesh": ["Amaravati", "Guntur", "Kakinada", "Kurnool", "Nellore", "Tirupati", "Vijayawada", "Visakhapatnam"],
      "Arunachal Pradesh": ["Itanagar", "Naharlagun", "Pasighat", "Tawang"],
      Assam: ["Dibrugarh", "Guwahati", "Jorhat", "Silchar", "Tezpur"],
      Bihar: ["Bhagalpur", "Gaya", "Muzaffarpur", "Patna"],
      Chhattisgarh: ["Bhilai", "Bilaspur", "Durg", "Raipur"],
      Goa: ["Mapusa", "Margao", "Panaji", "Vasco da Gama"],
      Gujarat: ["Ahmedabad", "Gandhinagar", "Rajkot", "Surat", "Vadodara"],
      Haryana: ["Faridabad", "Gurugram", "Hisar", "Panipat"],
      "Himachal Pradesh": ["Dharamshala", "Manali", "Shimla", "Solan"],
      Jharkhand: ["Bokaro", "Dhanbad", "Jamshedpur", "Ranchi"],
      Karnataka: ["Bengaluru", "Belagavi", "Hubballi", "Mangaluru", "Mysuru"],
      Kerala: ["Kochi", "Kozhikode", "Thiruvananthapuram", "Thrissur"],
      "Madhya Pradesh": ["Bhopal", "Gwalior", "Indore", "Jabalpur"],
      Maharashtra: ["Mumbai", "Nagpur", "Nashik", "Pune", "Thane"],
      Manipur: ["Imphal", "Thoubal"],
      Meghalaya: ["Shillong", "Tura"],
      Mizoram: ["Aizawl", "Lunglei"],
      Nagaland: ["Dimapur", "Kohima"],
      Odisha: ["Bhubaneswar", "Cuttack", "Puri", "Rourkela"],
      Punjab: ["Amritsar", "Jalandhar", "Ludhiana", "Mohali", "Patiala"],
      Rajasthan: ["Ajmer", "Jaipur", "Jodhpur", "Kota", "Udaipur"],
      Sikkim: ["Gangtok", "Namchi"],
      "Tamil Nadu": ["Chennai", "Coimbatore", "Madurai", "Salem", "Tiruchirappalli", "Tirunelveli"],
      Telangana: ["Hyderabad", "Karimnagar", "Khammam", "Warangal"],
      Tripura: ["Agartala", "Udaipur"],
      "Uttar Pradesh": ["Agra", "Ghaziabad", "Kanpur", "Lucknow", "Noida", "Varanasi"],
      Uttarakhand: ["Dehradun", "Haridwar", "Nainital", "Rishikesh"],
      "West Bengal": ["Asansol", "Durgapur", "Howrah", "Kolkata", "Siliguri"],
      "Andaman and Nicobar Islands": ["Port Blair"],
      Chandigarh: ["Chandigarh"],
      "Dadra and Nagar Haveli and Daman and Diu": ["Daman", "Silvassa"],
      Delhi: ["New Delhi"],
      "Jammu and Kashmir": ["Jammu", "Srinagar"],
      Ladakh: ["Kargil", "Leh"],
      Lakshadweep: ["Kavaratti"],
      "Puducherry": ["Karaikal", "Puducherry"],
    },
  },
  {
    code: "AE",
    name: "United Arab Emirates",
    subdivisions: {
      "Abu Dhabi": ["Abu Dhabi", "Al Ain", "Ruwais"],
      Ajman: ["Ajman", "Masfout"],
      "Dubai": ["Dubai", "Hatta"],
      Fujairah: ["Dibba Al-Fujairah", "Fujairah"],
      "Ras Al Khaimah": ["Ras Al Khaimah"],
      Sharjah: ["Kalba", "Khor Fakkan", "Sharjah"],
      "Umm Al Quwain": ["Umm Al Quwain"],
    },
  },
  {
    code: "US",
    name: "United States",
    subdivisions: {
      Alabama: ["Birmingham", "Huntsville", "Mobile", "Montgomery"], Alaska: ["Anchorage", "Fairbanks", "Juneau"],
      Arizona: ["Mesa", "Phoenix", "Scottsdale", "Tucson"], Arkansas: ["Fayetteville", "Little Rock"],
      California: ["Los Angeles", "Sacramento", "San Diego", "San Francisco", "San Jose"], Colorado: ["Boulder", "Colorado Springs", "Denver"],
      Connecticut: ["Bridgeport", "Hartford", "New Haven"], Delaware: ["Dover", "Wilmington"],
      "District of Columbia": ["Washington"], Florida: ["Jacksonville", "Miami", "Orlando", "Tampa"],
      Georgia: ["Atlanta", "Augusta", "Savannah"], Hawaii: ["Honolulu", "Hilo"],
      Idaho: ["Boise", "Idaho Falls"], Illinois: ["Chicago", "Naperville", "Springfield"],
      Indiana: ["Fort Wayne", "Indianapolis"], Iowa: ["Cedar Rapids", "Des Moines"],
      Kansas: ["Overland Park", "Topeka", "Wichita"], Kentucky: ["Lexington", "Louisville"],
      Louisiana: ["Baton Rouge", "New Orleans"], Maine: ["Augusta", "Portland"],
      Maryland: ["Baltimore", "Annapolis"], Massachusetts: ["Boston", "Cambridge", "Worcester"],
      Michigan: ["Ann Arbor", "Detroit", "Grand Rapids"], Minnesota: ["Minneapolis", "Saint Paul"],
      Mississippi: ["Jackson", "Gulfport"], Missouri: ["Kansas City", "St. Louis"],
      Montana: ["Billings", "Helena"], Nebraska: ["Lincoln", "Omaha"],
      Nevada: ["Henderson", "Las Vegas", "Reno"], "New Hampshire": ["Concord", "Manchester"],
      "New Jersey": ["Jersey City", "Newark", "Trenton"], "New Mexico": ["Albuquerque", "Santa Fe"],
      "New York": ["Albany", "Buffalo", "New York City"], "North Carolina": ["Charlotte", "Raleigh"],
      "North Dakota": ["Bismarck", "Fargo"], Ohio: ["Cincinnati", "Cleveland", "Columbus"],
      Oklahoma: ["Oklahoma City", "Tulsa"], Oregon: ["Eugene", "Portland", "Salem"],
      Pennsylvania: ["Harrisburg", "Philadelphia", "Pittsburgh"], "Rhode Island": ["Providence"],
      "South Carolina": ["Charleston", "Columbia"], "South Dakota": ["Pierre", "Sioux Falls"],
      Tennessee: ["Knoxville", "Memphis", "Nashville"], Texas: ["Austin", "Dallas", "Houston", "San Antonio"],
      Utah: ["Salt Lake City", "Provo"], Vermont: ["Burlington", "Montpelier"],
      Virginia: ["Richmond", "Virginia Beach"], Washington: ["Seattle", "Spokane", "Tacoma"],
      "West Virginia": ["Charleston", "Morgantown"], Wisconsin: ["Madison", "Milwaukee"],
      Wyoming: ["Cheyenne", "Casper"],
    },
  },
  {
    code: "GB",
    name: "United Kingdom",
    subdivisions: {
      England: ["Birmingham", "Bristol", "Leeds", "Liverpool", "London", "Manchester"],
      Scotland: ["Aberdeen", "Edinburgh", "Glasgow", "Inverness"],
      Wales: ["Cardiff", "Newport", "Swansea"],
      "Northern Ireland": ["Belfast", "Derry"],
    },
  },
  {
    code: "SG",
    name: "Singapore",
    subdivisions: {
      Central: ["Downtown Core", "Orchard", "Queenstown"],
      East: ["Bedok", "Pasir Ris", "Tampines"],
      North: ["Sembawang", "Woodlands"],
      Northeast: ["Hougang", "Punggol", "Sengkang"],
      West: ["Jurong East", "Jurong West", "Tuas"],
    },
  },
]

export const OTHER_LOCATION = "__OTHER__"

export function findLocationOption(options: string[], value: string): string | null {
  const normalized = value.trim().toLocaleLowerCase().replace(/[\s.-]+/g, "")
  if (!normalized) return null
  return options.find(option => option.toLocaleLowerCase().replace(/[\s.-]+/g, "") === normalized) ?? null
}
