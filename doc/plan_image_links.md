
# plan to add Gutenberg image processing feature

Implement an alternative way to convert WordPress images that begin with Gutenberg editor tags `<!-- wp:image` tag

Section `input` shows a complete example

If command line option or YAML configuration   
`gutenberg=clean`   
is given then convert the example type of input as shown in section `wanted output on gutenberg=clean`

If command line option or YAML configuration   
`gutenberg=source`   
is given then convert the example type of input as shown in section `wanted output on gutenberg=source`


## input
<!-- wp:image {"id":3357,"sizeSlug":"full","linkDestination":"media"} -->
<figure class="wp-block-image size-full"><a href="https://sukellus.ianleiman.com/wp-content/uploads/sites/2/2022/05/20220508_075950.jpg"><img src="https://sukellus.ianleiman.com/wp-content/uploads/sites/2/2022/05/20220508_075950.jpg" alt="" class="wp-image-3357"/></a><figcaption>Gulen sukelluskeskus</figcaption></figure>
<!-- /wp:image -->

## current output
<figure>

[![](images/20220508_075950.jpg)](https://sukellus.ianleiman.com/wp-content/uploads/sites/2/2022/05/20220508_075950.jpg)

<figcaption>

Gulen sukelluskeskus

</figcaption>

</figure>

## wanted output on gutenberg=clean
![Gulen sukelluskeskus](images/20220508_075950.jpg)

## wanted output on gutenberg=source
![Gulen sukelluskeskus](images/20220508_075950.jpg)
<!-- source: https://sukellus.ianleiman.com/wp-content/uploads/sites/2/2022/05/20220508_075950.jpg -->