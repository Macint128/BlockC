const wrap = (body: string) =>
  `<xml xmlns="https://developers.google.com/blockly/xml"><block type="c_main" id="main" x="80" y="60"><statement name="BODY">${body}</statement></block></xml>`;
const zeroReturn =
  '<block type="c_return" id="return"><value name="VALUE"><shadow type="c_number" id="return-zero"><field name="VALUE">0</field></shadow></value></block>';
export const POINTER_EXAMPLE_XML = wrap(
  `<block type="c_declare" id="count"><field name="NAME">count</field><field name="TYPE">int</field><value name="VALUE"><shadow type="c_number" id="forty-two"><field name="VALUE">42</field></shadow></value><next><block type="c_pointer" id="count-pointer"><field name="NAME">countPtr</field><field name="TYPE">int</field><field name="SOURCE">count</field><next><block type="c_print_value" id="print"><value name="VALUE"><block type="c_deref" id="dereference"><field name="REF">count-pointer</field></block></value><next>${zeroReturn}</next></block></next></block></next></block>`
);
export const HELLO_EXAMPLE_XML = wrap(
  `<block type="c_print_text" id="hello-print"><field name="TEXT">Hello, BlockC!</field><next>${zeroReturn}</next></block>`
);
export const PSP_EXAMPLE_XML = wrap(
  `<block type="c_psp_init" id="psp-init"><next><block type="c_psp_print" id="psp-print"><field name="TEXT">Hello, PSP!</field><next><block type="c_psp_wait" id="psp-wait"><value name="SECONDS"><shadow type="c_number" id="wait-one"><field name="VALUE">1</field></shadow></value><next><block type="c_psp_exit" id="psp-exit"><next>${zeroReturn}</next></block></next></block></next></block></next></block>`
);
export const EXAMPLES = {
  pointer: POINTER_EXAMPLE_XML,
  hello: HELLO_EXAMPLE_XML,
  psp: PSP_EXAMPLE_XML,
} as const;
export function getExampleXml(
  example: keyof typeof EXAMPLES = "pointer"
): string {
  return EXAMPLES[example];
}
