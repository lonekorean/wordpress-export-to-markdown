# plan: convert local links

Implement new feature that converts hyperlinks in WordPress posts and pages that are local to the blog but use full canonical URL to relative links. The base_blog URL is defined in the XML file.

The feature is enabled by command line option or YAML by configuring

`--convert-local-link=true`

For example if the base_blog is `https://sukellus.ianleiman.com`, and a post content contains link such as   
`<a href="https://sukellus.ianleiman.com/malediivit-2019/" data-type="post" data-id="2340">2019 onnistuin tekemään Malediivien matkan </a>`

it is converted to Markdown as   
 `[2019 onnistuin tekemään Malediivien matkan](/posts/malediivit-2019)` 

Same applies to **pages**, for example following WordPress input example   
`<a rel="noreferrer noopener" href="http://sukellus.ianleiman.com/vedenalainen-valokuvaus/olympus-c-8080wz/" data-type="page" data-id="1761" target="_blank">C-8080 WZ:n </a>>`

is converted to Markdown to   
 `[C-8080 WZ:n](/pages/olympus-c-8080wz)`

## xml file definition for base_blog example
`<wp:base_blog_url>https://sukellus.ianleiman.com</wp:base_blog_url>`