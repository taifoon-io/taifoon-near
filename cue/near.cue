// The shape of coord-lang/near.json, the NEAR rows of the coord language that src/ reads. The values come only from that file
// (scripts/vendor.mjs writes it); this schema refuses a copy that lost a field or changed its form.
//   cue vet -c cue/near.cue coord-lang/near.json
generated_from: string & !=""
network:        "near:mainnet"
market: {
	id:           string & !=""
	origin:       =~"^https://"
	handle:       =~"^[a-z][a-z0-9-]+$"
	a2a_path:     =~"^/"
	scheme:       "exact"
	x402_version: 2
}
token: {
	symbol:     string & !=""
	asset:      =~"^[0-9a-f]{64}$"
	intents_id: =~"^nep141:[0-9a-f]{64}$"
	decimals:   int & >=0 & <=18
}
pay_in: {
	by:     string & !=""
	quote:  =~"^https://"
	submit: =~"^https://"
	status: =~"^https://"
	destination: {network: =~"^eip155:[1-9][0-9]*$", symbol: string & !="", asset: string & !=""}
	slippage_bps: int & >0
}
cloud: {api: =~"^https://", docs: =~"^https://"}

// the bare asset is the intents id without its prefix
_asset: token.intents_id & "nep141:\(token.asset)"
